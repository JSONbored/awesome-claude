import { describe, expect, it } from "vitest";

import {
  repoStatsFromSignalsFile,
  signalsFileFromD1Response,
  SOURCE_REPO_SIGNALS_QUERY,
} from "../scripts/lib/source-repo-signals-file.mjs";

const d1 = (results: unknown) => ({ success: true, result: [{ results }] });

describe("signalsFileFromD1Response", () => {
  it("queries only rows whose last fetch succeeded", () => {
    expect(SOURCE_REPO_SIGNALS_QUERY).toContain("status = 'ok'");
    expect(SOURCE_REPO_SIGNALS_QUERY.trimStart()).toMatch(/^SELECT /);
  });

  it("keys signals by lowercase repo and keeps only valid values", () => {
    expect(
      signalsFileFromD1Response(
        d1([
          {
            repo: "Upstash/Context7",
            stars: 41234,
            forks: 2100,
            repo_updated_at: "2026-12-18T10:00:00Z",
          },
          { repo: "a/b", stars: 5, forks: null, repo_updated_at: null },
          { repo: "c/d", stars: -1, forks: 1.5, repo_updated_at: "" },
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

describe("repoStatsFromSignalsFile", () => {
  it("round-trips a written file into build stats", () => {
    const file = signalsFileFromD1Response(
      d1([
        { repo: "a/b", stars: 5, forks: 2, repo_updated_at: "2026-01-01" },
        { repo: "c/d", stars: 7 },
      ]),
      "now",
    );
    const stats = repoStatsFromSignalsFile(JSON.parse(JSON.stringify(file)));
    expect([...stats]).toEqual([
      ["a/b", { stars: 5, forks: 2, updatedAt: "2026-01-01" }],
      ["c/d", { stars: 7, forks: undefined, updatedAt: undefined }],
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
        "ok/repo": { stars: "12", forks: -3, updatedAt: 5 },
      },
    });
    expect([...stats]).toEqual([
      ["ok/repo", { stars: undefined, forks: undefined, updatedAt: undefined }],
    ]);
  });
});
