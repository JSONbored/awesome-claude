import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  applySourceRepoSignal,
  applySourceRepoSignalToEntry,
  collectSourceRepos,
  fetchGitHubSourceSignal,
  parseGitHubRepoUrl,
  querySourceRepoSignals,
  readSourceRepoSignalState,
  refreshSourceRepoSignalsForEntries,
  type SourceRepoSignalState,
} from "../apps/web/src/lib/source-repo-signals.server";
import { shouldRefreshSourceRepoSignal } from "../apps/web/src/lib/source-repo-signals-lib";
import { repoRoot } from "./helpers/registry-fixtures";
import { sqliteSiteDb } from "./helpers/sqlite-site-db";

type Row = {
  repo: string;
  stars: number | null;
  forks: number | null;
  pushed_at: string | null;
  license: string | null;
  archived: number | null;
  fetched_at: string;
  status: "ok" | "error";
  last_error: string | null;
};

class FakeD1 {
  rows = new Map<string, Row>();

  prepare(query: string) {
    return {
      bind: (...values: unknown[]) => ({
        all: async <T>() => {
          if (!query.includes("FROM source_repo_signals")) {
            return { results: [] as T[] };
          }
          const results = values
            .map((repo) => this.rows.get(String(repo)))
            .filter(Boolean) as T[];
          return { results };
        },
        first: async <T>() => null as T | null,
        run: async () => {
          if (query.includes("VALUES (?, ?, 'error'")) {
            const [repo, fetchedAt, lastError] = values;
            const key = String(repo);
            const existing = this.rows.get(key);
            this.rows.set(key, {
              repo: key,
              stars: existing?.stars ?? null,
              forks: existing?.forks ?? null,
              pushed_at: existing?.pushed_at ?? null,
              license: existing?.license ?? null,
              archived: existing?.archived ?? null,
              fetched_at: String(fetchedAt),
              status: "error",
              last_error: String(lastError),
            });
          } else {
            const [repo, stars, forks, pushedAt, license, archived, fetchedAt] =
              values;
            const key = String(repo);
            this.rows.set(key, {
              repo: key,
              stars: typeof stars === "number" ? stars : null,
              forks: typeof forks === "number" ? forks : null,
              pushed_at: typeof pushedAt === "string" ? pushedAt : null,
              license: typeof license === "string" ? license : null,
              archived: typeof archived === "number" ? archived : null,
              fetched_at: String(fetchedAt),
              status: "ok",
              last_error: null,
            });
          }
          return { success: true, meta: { changes: 1 } };
        },
      }),
    };
  }
}

function migratedDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of [
    "0009_source_repo_signals.sql",
    "0023_source_repo_license.sql",
    "0024_source_repo_activity.sql",
  ]) {
    const sql = path.join(repoRoot, "apps/web/migrations", file);
    sqlite.exec(fs.readFileSync(sql, "utf8"));
  }
  return sqlite;
}

describe("source repo signals", () => {
  it("parses GitHub repo URLs without treating volatile stats as source", () => {
    expect(parseGitHubRepoUrl("https://github.com/OpenAI/whisper.git")).toEqual(
      {
        owner: "OpenAI",
        repo: "whisper",
        key: "openai/whisper",
      },
    );
    expect(parseGitHubRepoUrl("https://example.com/OpenAI/whisper")).toBeNull();
    // The www. alias resolves to the same repo as the bare github.com host.
    expect(parseGitHubRepoUrl("https://www.github.com/OpenAI/whisper")).toEqual(
      {
        owner: "OpenAI",
        repo: "whisper",
        key: "openai/whisper",
      },
    );
    // Only a leading www. is stripped — other subdomains stay rejected.
    expect(
      parseGitHubRepoUrl("https://gist.github.com/OpenAI/whisper"),
    ).toBeNull();
  });

  it("strips stale generated stats when the cache is available but empty", () => {
    const state: SourceRepoSignalState = {
      available: true,
      signals: new Map(),
    };
    const entry = applySourceRepoSignal(
      {
        category: "tools",
        slug: "example",
        repoUrl: "https://github.com/example/tool",
        githubStars: 10,
        githubForks: 2,
        repoUpdatedAt: "2026-01-01T00:00:00Z",
        repoStats: {
          repository: "example/tool",
          url: "https://github.com/example/tool",
          stars: 10,
          forks: 2,
          updatedAt: "2026-01-01T00:00:00Z",
        },
      },
      state,
    );

    expect(entry).not.toHaveProperty("githubStars");
    expect(entry).not.toHaveProperty("githubForks");
    expect(entry).not.toHaveProperty("repoUpdatedAt");
    expect(entry).not.toHaveProperty("repoStats");
    expect(entry.repoUrl).toBe("https://github.com/example/tool");
    expect(applySourceRepoSignal({ title: "No repo" }, state)).toEqual({
      title: "No repo",
    });
    expect(
      applySourceRepoSignal(
        {
          repoUrl: "https://github.com/example/tool",
          githubStars: 1,
        },
        { available: false, signals: new Map() },
      ),
    ).toMatchObject({ githubStars: 1 });
  });

  it("overlays cached source signals without changing source provenance", () => {
    const state: SourceRepoSignalState = {
      available: true,
      signals: new Map([
        [
          "example/tool",
          {
            repo: "example/tool",
            stars: 42,
            forks: 7,
            repoUpdatedAt: "2026-06-02T00:00:00Z",
            fetchedAt: "2026-06-02T01:00:00Z",
            status: "ok",
            lastError: null,
          },
        ],
      ]),
    };

    expect(
      applySourceRepoSignal(
        {
          title: "Example",
          repoUrl: "https://github.com/example/tool",
        },
        state,
      ),
    ).toMatchObject({
      title: "Example",
      repoUrl: "https://github.com/example/tool",
      githubStars: 42,
      githubForks: 7,
      repoUpdatedAt: "2026-06-02T00:00:00Z",
      repoStats: {
        repository: "example/tool",
        url: "https://github.com/example/tool",
        stars: 42,
        forks: 7,
        updatedAt: "2026-06-02T00:00:00Z",
        appliesTo: "listing_source_repo",
        label: "Source repo",
      },
    });
  });

  it("refreshes bounded D1 cache rows from GitHub", async () => {
    const db = new FakeD1();
    const result = await refreshSourceRepoSignalsForEntries(
      [{ repoUrl: "https://github.com/example/tool" }],
      {
        db,
        now: new Date("2026-06-02T12:00:00Z"),
        fetcher: async () =>
          new Response(
            JSON.stringify({
              stargazers_count: 123,
              forks_count: 9,
              pushed_at: "2026-06-02T11:00:00Z",
            }),
            { status: 200 },
          ),
      },
    );

    expect(result).toMatchObject({
      available: true,
      totalRepos: 1,
      refreshed: 1,
      failed: 0,
    });
    const signals = await querySourceRepoSignals(db, ["example/tool"]);
    expect(signals.get("example/tool")).toMatchObject({
      stars: 123,
      forks: 9,
      repoUpdatedAt: "2026-06-02T11:00:00Z",
      status: "ok",
    });
    expect(await querySourceRepoSignals(db, [])).toEqual(new Map());
  });

  it("reads many repositories at once like the same ones in batches", async () => {
    const sqlite = migratedDatabase();
    const insert = sqlite.prepare(
      `INSERT INTO source_repo_signals (repo, stars, archived, fetched_at, status)
       VALUES (?, ?, ?, '2026-12-01T00:00:00Z', ?)`,
    );
    for (let index = 0; index < 130; index += 1)
      insert.run(
        `acme/${index}`,
        index % 7 ? index : null,
        index % 5 ? 0 : 1,
        index % 11 ? "ok" : "error",
      );
    const db = sqliteSiteDb(sqlite);
    // The last ones have no row, and the first ones are not asked for.
    const repos = Array.from(
      { length: 120 },
      (_, index) => `Acme/${index + 20}`,
    );

    const whole = await querySourceRepoSignals(db, repos);
    const batches = new Map(
      (
        await Promise.all(
          [0, 40, 80].map((from) =>
            querySourceRepoSignals(db, repos.slice(from, from + 40)),
          ),
        )
      ).flatMap((signals) => [...signals]),
    );
    expect(whole.size).toBe(110);
    expect(whole).toEqual(batches);
  });

  it("preserves last good values when upstream refresh fails", async () => {
    const db = new FakeD1();
    db.rows.set("example/tool", {
      repo: "example/tool",
      stars: 50,
      forks: 5,
      pushed_at: "2026-06-01T00:00:00Z",
      license: null,
      fetched_at: "2026-06-01T00:00:00Z",
      status: "ok",
      last_error: null,
    });

    const result = await refreshSourceRepoSignalsForEntries(
      [{ repoUrl: "https://github.com/example/tool" }],
      {
        db,
        now: new Date("2026-06-03T12:00:00Z"),
        fetcher: async () => new Response("nope", { status: 503 }),
      },
    );

    expect(result).toMatchObject({ refreshed: 0, failed: 1 });
    expect(db.rows.get("example/tool")).toMatchObject({
      stars: 50,
      forks: 5,
      pushed_at: "2026-06-01T00:00:00Z",
      status: "error",
    });
  });

  it("does not auto-bind process.env GITHUB_TOKEN in the fetch helper", async () => {
    const previousToken = process.env.GITHUB_TOKEN;
    process.env.GITHUB_TOKEN = "secret-token";
    const seenHeaders: HeadersInit[] = [];

    try {
      await fetchGitHubSourceSignal("example/tool", async (_url, init) => {
        seenHeaders.push(init?.headers ?? {});
        return new Response(
          JSON.stringify({
            private: false,
            stargazers_count: 10,
            forks_count: 2,
            pushed_at: "2026-06-02T11:00:00Z",
          }),
          { status: 200 },
        );
      });
    } finally {
      if (previousToken === undefined) {
        delete process.env.GITHUB_TOKEN;
      } else {
        process.env.GITHUB_TOKEN = previousToken;
      }
    }

    expect(seenHeaders).toHaveLength(1);
    expect(JSON.stringify(seenHeaders[0]).toLowerCase()).not.toContain(
      "authorization",
    );
  });

  it("sends GITHUB_TOKEN from the refresh job when configured", async () => {
    const previousToken = process.env.GITHUB_TOKEN;
    process.env.GITHUB_TOKEN = "job-token";
    const seenAuth: Array<string | null> = [];
    const db = new FakeD1();

    try {
      await refreshSourceRepoSignalsForEntries(
        [{ repoUrl: "https://github.com/example/tool" }],
        {
          db,
          now: new Date("2026-06-02T12:00:00Z"),
          fetcher: async (_url, init) => {
            seenAuth.push(new Headers(init?.headers).get("authorization"));
            return new Response(
              JSON.stringify({
                stargazers_count: 10,
                forks_count: 2,
                pushed_at: "2026-06-02T11:00:00Z",
              }),
              { status: 200 },
            );
          },
        },
      );
    } finally {
      if (previousToken === undefined) {
        delete process.env.GITHUB_TOKEN;
      } else {
        process.env.GITHUB_TOKEN = previousToken;
      }
    }

    expect(seenAuth).toEqual(["Bearer job-token"]);
  });

  it("skips error rows still inside the backoff window so stale-ok repos can refresh", async () => {
    const db = new FakeD1();
    db.rows.set("aaa/broken", {
      repo: "aaa/broken",
      stars: null,
      forks: null,
      pushed_at: null,
      license: null,
      fetched_at: "2026-06-02T00:00:00Z",
      status: "error",
      last_error: "github_api_404",
    });
    db.rows.set("zzz/stale", {
      repo: "zzz/stale",
      stars: 1,
      forks: 0,
      pushed_at: "2026-05-01T00:00:00Z",
      license: null,
      fetched_at: "2026-06-01T00:00:00Z",
      status: "ok",
      last_error: null,
    });

    const fetched: string[] = [];
    const result = await refreshSourceRepoSignalsForEntries(
      [
        { repoUrl: "https://github.com/aaa/broken" },
        { repoUrl: "https://github.com/zzz/stale" },
      ],
      {
        db,
        now: new Date("2026-06-03T12:00:00Z"),
        limit: 1,
        fetcher: async (url) => {
          const href = String(url);
          if (href.includes("api.github.com")) {
            const match = href.match(/repos\/([^/]+\/[^/]+)/);
            if (match) fetched.push(match[1].toLowerCase());
            return new Response(
              JSON.stringify({
                stargazers_count: 9,
                forks_count: 1,
                pushed_at: "2026-06-03T00:00:00Z",
              }),
              { status: 200 },
            );
          }
          return new Response("nope", { status: 404 });
        },
      },
    );

    expect(result).toMatchObject({ refreshed: 1, failed: 0 });
    expect(fetched).toEqual(["zzz/stale"]);
    expect(db.rows.get("aaa/broken")).toMatchObject({ status: "error" });
  });

  it("rejects private GitHub repository payloads before caching", async () => {
    const db = new FakeD1();
    const result = await refreshSourceRepoSignalsForEntries(
      [{ repoUrl: "https://github.com/example/private-tool" }],
      {
        db,
        now: new Date("2026-06-02T12:00:00Z"),
        fetcher: async () =>
          new Response(
            JSON.stringify({
              private: true,
              stargazers_count: 123,
              forks_count: 9,
              pushed_at: "2026-06-02T11:00:00Z",
            }),
            { status: 200 },
          ),
      },
    );

    expect(result).toMatchObject({ refreshed: 0, failed: 1 });
    expect(db.rows.get("example/private-tool")).toMatchObject({
      stars: null,
      forks: null,
      pushed_at: null,
      status: "error",
      last_error: "github_api_private_repo",
    });
  });

  it("falls back to Shields stars when GitHub is unavailable", async () => {
    let call = 0;
    const signal = await fetchGitHubSourceSignal("example/tool", async () => {
      call += 1;
      if (call === 1) return new Response("unavailable", { status: 503 });
      return new Response(JSON.stringify({ value: "1.2k" }), { status: 200 });
    });

    expect(signal).toEqual({
      stars: 1200,
      forks: null,
      repoUpdatedAt: null,
    });
  });

  it("collects repo keys, handles empty runtime state, and skips fresh cache rows", async () => {
    expect(
      collectSourceRepos([
        { repoUrl: "https://github.com/Example/Tool" },
        { repoStats: { url: "git@github.com:example/tool.git" } },
        { repoUrl: "https://example.com/not-github" },
      ]),
    ).toEqual(["example/tool"]);

    await expect(readSourceRepoSignalState([])).resolves.toEqual({
      available: false,
      signals: new Map(),
    });
    await expect(applySourceRepoSignalToEntry(null)).resolves.toBeNull();
    await expect(
      applySourceRepoSignalToEntry({
        title: "Runtime entry",
        repoUrl: "https://github.com/example/tool",
      }),
    ).resolves.toMatchObject({
      title: "Runtime entry",
      repoUrl: "https://github.com/example/tool",
    });

    const db = new FakeD1();
    db.rows.set("example/tool", {
      repo: "example/tool",
      stars: 50,
      forks: 5,
      pushed_at: "2026-06-01T00:00:00Z",
      license: null,
      fetched_at: "2026-06-03T00:00:00Z",
      status: "ok",
      last_error: null,
    });
    await expect(
      refreshSourceRepoSignalsForEntries(
        [
          { repoUrl: "https://github.com/example/tool" },
          { repoUrl: "https://github.com/example/other" },
        ],
        {
          db,
          now: new Date("2026-06-03T12:00:00Z"),
          limit: 1,
          fetcher: async () =>
            new Response(
              JSON.stringify({
                stargazers_count: 7,
                forks_count: 1,
                pushed_at: "2026-06-03T11:00:00Z",
              }),
            ),
        },
      ),
    ).resolves.toMatchObject({
      available: true,
      totalRepos: 2,
      refreshed: 1,
      failed: 0,
    });
    expect(db.rows.get("example/tool")?.stars).toBe(50);
    expect(db.rows.get("example/other")?.stars).toBe(7);
    await expect(
      refreshSourceRepoSignalsForEntries(
        [{ repoUrl: "https://github.com/example/tool" }],
        { db: null },
      ),
    ).resolves.toEqual({
      available: false,
      totalRepos: 0,
      refreshed: 0,
      failed: 0,
    });
  });

  it("classifies GitHub source signal failures and sparse payloads", async () => {
    await expect(fetchGitHubSourceSignal("missing-slash")).rejects.toThrow(
      "invalid_repo",
    );
    await expect(
      fetchGitHubSourceSignal("example/tool", async () => {
        throw new Error("offline");
      }),
    ).rejects.toThrow("offline");
    await expect(
      fetchGitHubSourceSignal("example/tool", async () => {
        return new Response(JSON.stringify({ message: "n/a" }), {
          status: 503,
        });
      }),
    ).rejects.toThrow("github_api_503");
    let fallbackCall = 0;
    await expect(
      fetchGitHubSourceSignal("example/tool", async () => {
        fallbackCall += 1;
        if (fallbackCall === 1) {
          return new Response("unavailable", { status: 503 });
        }
        throw new Error("shields offline");
      }),
    ).rejects.toThrow("github_api_503");
    await expect(
      fetchGitHubSourceSignal(
        "example/tool",
        async () => new Response(JSON.stringify({}), { status: 200 }),
      ),
    ).resolves.toEqual({
      stars: null,
      forks: null,
      repoUpdatedAt: null,
    });
  });

  it("stores what GitHub says through the migrated table, and keeps it when it is silent", async () => {
    const sqlite = migratedDatabase();
    const db = sqliteSiteDb(sqlite);
    const refresh = async (day: number, response: () => Response) => {
      await refreshSourceRepoSignalsForEntries(
        [{ repoUrl: "https://github.com/example/tool" }],
        {
          db,
          now: new Date(Date.UTC(2026, 5, day)),
          fetcher: async () => response(),
        },
      );
      const signals = await querySourceRepoSignals(db, ["example/tool"]);
      return signals.get("example/tool");
    };
    const github = (license: unknown, archived: boolean) => () =>
      Response.json({
        stargazers_count: 5,
        forks_count: 1,
        pushed_at: "2026-01-02T00:00:00Z",
        updated_at: "2026-05-31T00:00:00Z",
        license,
        archived,
      });

    expect(
      await refresh(1, github({ spdx_id: "Apache-2.0" }, true)),
    ).toMatchObject({
      stars: 5,
      // The last push, not the last star.
      repoUpdatedAt: "2026-01-02T00:00:00Z",
      archived: true,
      license: "Apache-2.0",
      fetchedAt: "2026-06-01T00:00:00.000Z",
      status: "ok",
    });
    // The rest stays when GitHub fails, also when Shields still answers with stars.
    const failed = () => new Response("nope", { status: 503 });
    expect(await refresh(3, failed)).toMatchObject({
      license: "Apache-2.0",
      status: "error",
    });
    let calls = 0;
    const shields = () =>
      calls++ === 0 ? failed() : Response.json({ value: "1.2k" });
    expect(await refresh(12, shields)).toMatchObject({
      stars: 1200,
      forks: 1,
      repoUpdatedAt: "2026-01-02T00:00:00Z",
      archived: true,
      license: "Apache-2.0",
      status: "ok",
    });
    // A repository that drops its license loses it here too, and one can come back.
    expect(await refresh(20, github(null, false))).toMatchObject({
      stars: 5,
      archived: false,
      license: "NONE",
      status: "ok",
    });
    sqlite.close();
  });

  it("refreshes a fresh row again only while something was never read", () => {
    const now = Date.parse("2026-06-02T00:00:00Z");
    const row = (
      license: string | null,
      status: "ok" | "error" = "ok",
      archived: boolean | null = false,
    ) => ({
      repo: "example/tool",
      stars: 5,
      forks: 1,
      repoUpdatedAt: null,
      license,
      archived,
      fetchedAt: "2026-06-01T23:00:00Z",
      status,
      lastError: null,
    });
    expect(shouldRefreshSourceRepoSignal(row(null), now)).toBe(true);
    expect(shouldRefreshSourceRepoSignal(row("NONE"), now)).toBe(false);
    expect(shouldRefreshSourceRepoSignal(row("MIT"), now)).toBe(false);
    expect(shouldRefreshSourceRepoSignal(row(null, "error"), now)).toBe(false);
    expect(shouldRefreshSourceRepoSignal(row("MIT", "ok", null), now)).toBe(
      true,
    );
  });

  it("reads the rows read longest ago first when more are due than fit", async () => {
    const db = new FakeD1();
    const days = { "a/one": 3, "b/two": 1, "c/three": 2 };
    for (const [repo, day] of Object.entries(days)) {
      db.rows.set(repo, {
        repo,
        stars: 1,
        forks: 1,
        pushed_at: null,
        license: "MIT",
        fetched_at: `2026-06-0${day}T00:00:00.000Z`,
        status: "ok",
        last_error: null,
      });
    }
    const read: string[] = [];
    await refreshSourceRepoSignalsForEntries(
      Object.keys(days).map((repo) => ({
        repoUrl: `https://github.com/${repo}`,
      })),
      {
        db,
        limit: 2,
        now: new Date("2026-06-10T00:00:00Z"),
        fetcher: async (url) => {
          read.push(String(url).split("/repos/")[1]);
          return Response.json({ stargazers_count: 2, license: null });
        },
      },
    );
    expect(read).toEqual(["b/two", "c/three"]);
  });

  it("puts the license on the entry and strips it with the other stats", () => {
    const repoUrl = "https://github.com/example/tool";
    const apply = (license: string | null, known = true) => {
      const signal = {
        repo: "example/tool",
        stars: 5,
        forks: null,
        repoUpdatedAt: null,
        license,
        fetchedAt: "2026-06-01T00:00:00Z",
        status: "ok" as const,
        lastError: null,
      };
      return applySourceRepoSignal(
        { repoUrl, repoLicense: "GPL-3.0", repoStats: { license: "GPL-3.0" } },
        {
          available: true,
          signals: new Map(known ? [[signal.repo, signal]] : []),
        },
      );
    };
    expect(apply("MIT")).toMatchObject({
      repoLicense: "MIT",
      repoStats: { license: "MIT" },
    });
    expect(apply(null).repoStats?.license).toBeUndefined();
    expect(apply(null, false)).toEqual({ repoUrl });
  });
});
