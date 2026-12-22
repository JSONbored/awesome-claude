import { describe, expect, it } from "vitest";

import {
  entryContentUpdatedAt,
  parseGitContentUpdatedAt,
} from "../scripts/lib/git-content-updated-at.mjs";

describe("parseGitContentUpdatedAt", () => {
  it("maps each content .mdx path to its commit timestamp", () => {
    const output = [
      "@@heyclaude:2026-02-02T00:00:00Z",
      "content/agents/a.mdx",
      "content/mcp/b.mdx",
    ].join("\n");
    expect([...parseGitContentUpdatedAt(output).entries()]).toEqual([
      ["content/agents/a.mdx", "2026-02-02T00:00:00Z"],
      ["content/mcp/b.mdx", "2026-02-02T00:00:00Z"],
    ]);
  });

  it("keeps the first (most recent) timestamp for a repeated path", () => {
    const output = [
      "@@heyclaude:2026-02-02T00:00:00Z",
      "content/agents/a.mdx",
      "@@heyclaude:2026-01-01T00:00:00Z",
      "content/agents/a.mdx",
    ].join("\n");
    expect(parseGitContentUpdatedAt(output).get("content/agents/a.mdx")).toBe(
      "2026-02-02T00:00:00Z",
    );
  });

  it("skips non-content paths and non-mdx files", () => {
    const output = [
      "@@heyclaude:2026-02-02T00:00:00Z",
      "content/agents/a.mdx",
      "README.md",
      "content/agents/a.json",
    ].join("\n");
    expect([...parseGitContentUpdatedAt(output).keys()]).toEqual([
      "content/agents/a.mdx",
    ]);
  });

  it("skips file lines that appear before any commit marker", () => {
    const output = ["content/agents/orphan.mdx"].join("\n");
    expect(parseGitContentUpdatedAt(output).size).toBe(0);
  });

  it("resets on a blank commit marker so later files are skipped", () => {
    const output = ["@@heyclaude:", "content/agents/a.mdx"].join("\n");
    expect(parseGitContentUpdatedAt(output).size).toBe(0);
  });

  it("returns an empty map for empty/nullish output", () => {
    expect(parseGitContentUpdatedAt("").size).toBe(0);
    expect(parseGitContentUpdatedAt(null).size).toBe(0);
  });
});

describe("entryContentUpdatedAt", () => {
  const dateAdded = "2026-06-19";

  it("prefers the entry's own date, then its last commit, then dateAdded", () => {
    const committedAt = "2026-07-01T09:00:00Z";
    expect(
      entryContentUpdatedAt(
        { dateAdded, contentUpdatedAt: "2026-08-01" },
        committedAt,
      ),
    ).toBe("2026-08-01");
    expect(entryContentUpdatedAt({ dateAdded }, committedAt)).toBe(
      "2026-07-01T09:00:00.000Z",
    );
    expect(entryContentUpdatedAt({ dateAdded }, undefined)).toBe(dateAdded);
  });

  it("gives the commit's UTC day, not the committer's", () => {
    // 20:01 on the 18th in California is 04:01 on the 19th in UTC.
    expect(
      entryContentUpdatedAt({ dateAdded }, "2026-06-18T20:01:09-08:00"),
    ).toBe("2026-06-19T04:01:09.000Z");
  });

  it("never dates a change before the entry was added", () => {
    // Merged the evening before dateAdded in UTC.
    expect(entryContentUpdatedAt({ dateAdded }, "2026-06-18T20:35:54Z")).toBe(
      dateAdded,
    );
  });
});
