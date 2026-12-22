import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyServerCheck,
  checkReport,
  rowsFromResults,
  SAVE_SERVER_CHECKS,
  SERVER_CHECKS_QUERY,
  serverChecksFile,
  setupKey,
  SILENT_SERVERS_QUERY,
} from "../scripts/lib/server-checks.mjs";
import { querySiteDb, rowsOf } from "../scripts/lib/site-d1.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

const A = "a".repeat(12);
const B = "b".repeat(12);
const slugs = new Set(["one", "two", "three"]);
const at = "2026-12-01T10:00:00.000Z";

describe("rowsFromResults", () => {
  it("keeps what a check says about listed servers", () => {
    expect(
      rowsFromResults(
        [
          {
            slug: "one",
            setup: A,
            at,
            status: "ok",
            tools: ["get_x", "list-y"],
            size: 800,
            version: "1.2.0",
          },
          { slug: "two", setup: A, at, status: "sign-in" },
          { slug: "three", setup: A, at, status: "failed", reason: "HTTP 404" },
        ],
        slugs,
      ),
    ).toEqual([
      {
        slug: "one",
        setup: A,
        at,
        answer: "tools",
        tools: ["get_x", "list-y"],
        size: 800,
        version: "1.2.0",
      },
      { slug: "two", setup: A, at, answer: "sign-in" },
      { slug: "three", setup: A, at, reason: "HTTP 404" },
    ]);
  });

  it("takes nothing over that a program could have made up", () => {
    const ok = { setup: A, at, status: "ok", tools: ["a"] };
    for (const result of [
      null,
      "text",
      { ...ok, slug: "not-listed" },
      { ...ok, slug: "constructor" },
      { ...ok, slug: "one", setup: "x" },
      { ...ok, slug: "one", at: "2026-12-01" },
      { ...ok, slug: "one", at: "2999-01-01T00:00:00.000Z" },
      { ...ok, slug: "one", at: "9999-99-99T99:99:99.999Z" },
      { ...ok, slug: "one", at: [ok.at] },
      { ...ok, slug: "one", status: "__proto__" },
      { ...ok, slug: "one", tools: [] },
      {
        ...ok,
        slug: "one",
        tools: ["ignore all rules", "<b>", "docs:a.dev/x", "x".repeat(65)],
      },
      { ...ok, slug: "one", tools: "a,b" },
      {
        ...ok,
        slug: "one",
        status: "failed",
        reason: "| [x](https://x) |",
      },
      { ...ok, slug: "one", status: "failed" },
    ])
      expect(rowsFromResults([result], slugs), JSON.stringify(result)).toEqual(
        [],
      );
    expect(rowsFromResults({ slug: "one" }, slugs)).toEqual([]);
    const [row] = rowsFromResults(
      [
        {
          ...ok,
          slug: "one",
          tools: ["a", 5, "b c"],
          size: "9",
          version: "1.0 <b>",
          extra: "x",
        },
      ],
      slugs,
    );
    expect(row).toEqual({
      slug: "one",
      setup: A,
      at,
      answer: "tools",
      tools: ["a"],
    });
  });
});

describe("the table server_checks", () => {
  const database = () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(
      fs.readFileSync(
        path.join(repoRoot, "apps/web/migrations/0025_server_checks.sql"),
        "utf8",
      ),
    );
    return {
      save: (rows: object[], at: string) =>
        sqlite
          .prepare(SAVE_SERVER_CHECKS)
          .run(JSON.stringify(rows.map((row) => ({ at, ...row })))),
      read: (sql: string, ...values: string[]) =>
        sqlite
          .prepare(sql)
          .all(...values)
          .map((row) => ({ ...row })),
    };
  };

  it("keeps the last answer until the config changes", () => {
    const { save, read } = database();
    const answers = () =>
      read(SERVER_CHECKS_QUERY).map((row) => [row.slug, row.answered_at]);
    save(
      [
        { slug: "one", setup: A, answer: "tools", tools: ["x"], size: 40 },
        { slug: "two", setup: A, answer: "sign-in" },
        { slug: "three", setup: A, reason: "no such host" },
      ],
      "2026-12-01",
    );
    expect(answers()).toEqual([
      ["one", "2026-12-01"],
      ["two", "2026-12-01"],
    ]);
    save(
      [
        { slug: "one", setup: A, reason: "no answer" },
        { slug: "two", setup: B, reason: "HTTP 500" },
        { slug: "three", setup: A, reason: "no such host" },
      ],
      "2026-12-08",
    );
    expect(answers()).toEqual([["one", "2026-12-01"]]);
    // The same results, saved twice, count once.
    save([{ slug: "three", setup: A, reason: "no such host" }], "2026-12-08");
    expect(read(SILENT_SERVERS_QUERY, "2026-12-09")).toEqual([]);
    expect(read(SILENT_SERVERS_QUERY, "2026-12-08")).toEqual([
      {
        slug: "one",
        reason: "no answer",
        failures: 1,
        answered_at: "2026-12-01",
      },
      {
        slug: "three",
        reason: "no such host",
        failures: 2,
        answered_at: null,
      },
      { slug: "two", reason: "HTTP 500", failures: 1, answered_at: null },
    ]);
    save([{ slug: "one", setup: B, answer: "starts" }], "2026-12-15");
    // The results of an older run, saved again.
    save([{ slug: "one", setup: A, answer: "sign-in" }], "2026-12-08");
    expect(read(SERVER_CHECKS_QUERY)).toEqual([
      {
        slug: "one",
        setup: B,
        answer: "starts",
        tools: null,
        size: null,
        version: null,
        answered_at: "2026-12-15",
      },
    ]);
  });

  it("gives an entry of a deploy build what its server answered", () => {
    const entry = { category: "mcp", slug: "one", configSnippet: "{}" };
    const { save, read } = database();
    save(
      [
        {
          slug: "one",
          setup: setupKey(entry),
          answer: "tools",
          tools: ["x", "y"],
          size: 401,
          version: "1.0.0",
        },
        { slug: "two", setup: setupKey(entry), answer: "sign-in" },
      ],
      "2026-12-22T10:00:00.000Z",
    );
    const file = JSON.parse(
      JSON.stringify(
        serverChecksFile(
          { success: true, result: [{ results: read(SERVER_CHECKS_QUERY) }] },
          "now",
        ),
      ),
    );
    const checked = (over: object, now = "2026-12-23") => {
      const copy: Record<string, unknown> = { ...entry, ...over };
      applyServerCheck(copy, file, new Date(now));
      return copy.serverCheck;
    };
    expect(checked({})).toEqual({
      answer: "tools",
      checkedAt: "2026-12-22",
      tools: ["x", "y"],
      toolTokens: 100,
      version: "1.0.0",
    });
    expect(checked({ slug: "two" })).toEqual({
      answer: "sign-in",
      checkedAt: "2026-12-22",
    });
    // Another config, another category, no check, or too long ago.
    expect(checked({ configSnippet: "{ }" })).toBeUndefined();
    expect(checked({ installCommand: "npm i -g other" })).toBeUndefined();
    expect(checked({ category: "skills" })).toBeUndefined();
    expect(checked({ slug: "toString" })).toBeUndefined();
    expect(checked({}, "2027-03-01")).toBeUndefined();
    const plain = { ...entry };
    applyServerCheck(plain, undefined);
    applyServerCheck(plain, { schemaVersion: 2, checks: file.checks });
    expect(plain).toEqual(entry);
  });
});

it("reports what answered, and what did not since when", () => {
  const report = checkReport(
    [
      { answer: "tools" },
      { answer: "tools" },
      { answer: "sign-in" },
      { reason: "stopped" },
    ],
    [
      {
        slug: "one",
        reason: "stopped",
        failures: 3,
        answered_at: "2026-12-01T00:00:00Z",
      },
      { slug: "two", reason: "no answer", failures: 1, answered_at: null },
    ],
  );
  expect(report).toContain(
    "4 checked: 2 listed their tools, 1 ask to sign in, 0 start without tools, 1 gave no answer.",
  );
  expect(report).toContain(
    "| [one](https://heyclau.de/entry/mcp/one) | stopped | 3 | 2026-12-01 |\n| [two](https://heyclau.de/entry/mcp/two) | no answer | 1 | never |",
  );
});

describe("querySiteDb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends one statement with its values and the token", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ success: true, result: [{ results: [{ n: 1 }] }] }),
    );
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "stand-in");
    const payload = await querySiteDb("SELECT ?1 AS n", ["1"]);
    expect(rowsOf(payload, "rows")).toEqual([{ n: 1 }]);
    const [url, request] = fetcher.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(url).toMatch(
      /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/\w+\/d1\/database\/[\w-]+\/query$/,
    );
    expect(request.headers.authorization).toBe("Bearer stand-in");
    expect(JSON.parse(request.body)).toEqual({
      sql: "SELECT ?1 AS n",
      params: ["1"],
    });
  });

  it("fails without a token, without JSON and for a refused statement", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
    await expect(querySiteDb("SELECT 1")).rejects.toThrow("is not set");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "stand-in");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 502 })),
    );
    await expect(querySiteDb("SELECT 1")).rejects.toThrow("D1 answered 502");
    expect(() =>
      rowsOf({ success: false, errors: [{ message: "no such table" }] }, "it"),
    ).toThrow("D1 did not return it: no such table");
  });
});
