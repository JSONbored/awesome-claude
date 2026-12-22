import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  applyRepoStats,
  repoStatsFromSignalsFile,
  signalsFileFromD1Response,
  SOURCE_REPO_SIGNALS_QUERY,
  summarizeD1SignalRows,
} from "../scripts/lib/source-repo-signals-file.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

const d1 = (results: unknown) => ({ success: true, result: [{ results }] });

describe("signalsFileFromD1Response", () => {
  it("is one read-only statement over every row", () => {
    expect(SOURCE_REPO_SIGNALS_QUERY).toMatch(
      /^SELECT [a-z_, ]+ FROM source_repo_signals$/,
    );
  });

  it("carries every stat from the migrated table to the entry", () => {
    const sqlite = new DatabaseSync(":memory:");
    for (const file of [
      "0009_source_repo_signals.sql",
      "0023_source_repo_license.sql",
      "0024_source_repo_activity.sql",
    ]) {
      const sql = path.join(repoRoot, "apps/web/migrations", file);
      sqlite.exec(fs.readFileSync(sql, "utf8"));
    }
    sqlite.exec(
      "INSERT INTO source_repo_signals (repo, stars, forks, pushed_at, license, archived, fetched_at) VALUES ('a/b', 5, 2, '2026-01-01', 'MIT', 1, 'now')",
    );
    const rows = sqlite.prepare(SOURCE_REPO_SIGNALS_QUERY).all();
    sqlite.close();

    const file = JSON.stringify(signalsFileFromD1Response(d1(rows), "now"));
    const stats = repoStatsFromSignalsFile(JSON.parse(file));
    const entry = { title: "Example" };
    applyRepoStats(entry, stats.get("a/b") ?? {}, true);
    expect(entry).toEqual({
      title: "Example",
      githubStars: 5,
      githubForks: 2,
      repoUpdatedAt: "2026-01-01",
      repoLicense: "MIT",
      repoArchived: true,
    });
    // A hosted service goes on without the repository of its old client.
    applyRepoStats(entry, stats.get("a/b") ?? {}, false);
    expect(entry).toMatchObject({ repoArchived: false });
    // Not asked yet is no answer.
    applyRepoStats(entry, { stars: 5 }, true);
    expect(entry).toMatchObject({ repoArchived: null });
  });

  it("keeps the last good values of a repo whose latest fetch failed", () => {
    expect(
      signalsFileFromD1Response(
        d1([
          {
            repo: "a/b",
            stars: 5,
            status: "error",
            last_error: "github_api_403",
          },
          {
            repo: "c/d",
            stars: null,
            status: "error",
            last_error: "github_api_404",
          },
        ]),
        "now",
      ).signals,
    ).toEqual({ "a/b": { stars: 5 } });
  });

  it("keys signals by lowercase repo and keeps only valid values", () => {
    expect(
      signalsFileFromD1Response(
        d1([
          {
            repo: "Upstash/Context7",
            stars: 41234,
            forks: 2100,
            pushed_at: "2026-12-18T10:00:00Z",
          },
          { repo: "a/b", stars: 5, forks: null, pushed_at: null },
          { repo: "c/d", stars: -1, forks: 1.5, pushed_at: "" },
          { repo: "not a repo", stars: 9 },
          { repo: "e/f/g", stars: 9 },
          { stars: 9 },
          null,
        ]),
        "2026-12-19T00:00:00.000Z",
      ),
    ).toEqual({
      schemaVersion: 1,
      generatedAt: "2026-12-19T00:00:00.000Z",
      signals: {
        "upstash/context7": {
          stars: 41234,
          forks: 2100,
          updatedAt: "2026-12-18T10:00:00Z",
        },
        "a/b": { stars: 5 },
      },
    });
  });

  it("throws on an error response instead of returning a file", () => {
    expect(() =>
      signalsFileFromD1Response(
        { success: false, errors: [{ message: "Authentication error" }] },
        "now",
      ),
    ).toThrow("Authentication error");
    expect(() => signalsFileFromD1Response(null, "now")).toThrow(
      "D1 did not return source repo signals.",
    );
    expect(() =>
      signalsFileFromD1Response({ success: true, result: [] }, "now"),
    ).toThrow();
  });
});

describe("summarizeD1SignalRows", () => {
  it("counts tracked repos, missing values and failure reasons", () => {
    expect(
      summarizeD1SignalRows(
        d1([
          { repo: "a/b", stars: 5, status: "ok" },
          {
            repo: "c/d",
            stars: 2,
            status: "error",
            last_error: "github_api_403",
          },
          {
            repo: "e/f",
            stars: null,
            status: "error",
            last_error: "github_api_403",
          },
          {
            repo: "g/h",
            stars: null,
            status: "error",
            last_error: "github_api_404\n<b>",
          },
          { repo: "i/j", stars: null, status: "error", last_error: null },
        ]),
      ),
    ).toEqual([
      "5 repos tracked, 3 without stars or forks",
      "4 failed their latest fetch: github_api_403 x2, github_api_404b x1, unknown x1",
    ]);
  });

  it("omits the reasons when nothing failed and returns nothing for an error response", () => {
    expect(
      summarizeD1SignalRows(d1([{ repo: "a/b", stars: 1, status: "ok" }])),
    ).toEqual([
      "1 repos tracked, 0 without stars or forks",
      "0 failed their latest fetch",
    ]);
    expect(summarizeD1SignalRows({ success: false })).toEqual([]);
  });
});

describe("repoStatsFromSignalsFile", () => {
  it("round-trips a written file into build stats", () => {
    const file = signalsFileFromD1Response(
      d1([
        {
          repo: "a/b",
          stars: 5,
          forks: 2,
          pushed_at: "2026-01-01",
          license: "Apache-2.0",
          archived: 1,
        },
        { repo: "c/d", stars: 7, license: "not an SPDX id", archived: 0 },
      ]),
      "now",
    );
    const stats = repoStatsFromSignalsFile(JSON.parse(JSON.stringify(file)));
    expect([...stats]).toEqual([
      [
        "a/b",
        {
          stars: 5,
          forks: 2,
          updatedAt: "2026-01-01",
          license: "Apache-2.0",
          archived: true,
        },
      ],
      [
        "c/d",
        {
          stars: 7,
          forks: undefined,
          updatedAt: undefined,
          license: undefined,
          archived: false,
        },
      ],
    ]);
  });

  it("ignores a file of another shape and invalid entries", () => {
    expect(repoStatsFromSignalsFile(null).size).toBe(0);
    expect(
      repoStatsFromSignalsFile({ schemaVersion: 2, signals: {} }).size,
    ).toBe(0);
    expect(
      repoStatsFromSignalsFile({ schemaVersion: 1, signals: ["a/b"] }).size,
    ).toBe(0);
    const stats = repoStatsFromSignalsFile({
      schemaVersion: 1,
      signals: {
        "A/B": { stars: 1 },
        "x/y": null,
        "ok/repo": { stars: "12", forks: -3, updatedAt: 5, license: "<b>" },
      },
    });
    expect([...stats]).toEqual([
      [
        "ok/repo",
        {
          stars: undefined,
          forks: undefined,
          updatedAt: undefined,
          license: undefined,
          archived: undefined,
        },
      ],
    ]);
  });
});
