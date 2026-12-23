import { describe, expect, it } from "vitest";

import {
  lastGoodCommunitySignalCounts,
  queryCommunitySignalCounts,
} from "@/lib/community-signals";
import { D1_WHOLE_TABLE_KEY_THRESHOLD } from "@/lib/d1-batch";
import { queryIntentEventCounts } from "@/lib/intent-events-lib";
import { querySourceRepoSignals } from "@/lib/source-repo-signals.server";
import { lastGoodVoteCounts, queryVoteCounts } from "@/lib/votes";

// Registry-wide count reads (trending: ~1,400 entries) read each table once instead of 58 batched queries per table.
function recordingDb(rows: Record<string, unknown>[]) {
  const statements: { sql: string; values: unknown[] }[] = [];
  return {
    statements,
    db: {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            statements.push({ sql, values });
            return {
              all: async () => ({ results: rows }),
              first: async () => rows[0] ?? null,
              run: async () => ({ success: true }),
            };
          },
        };
      },
    },
  };
}

const many = (prefix: string) =>
  Array.from(
    { length: D1_WHOLE_TABLE_KEY_THRESHOLD + 1 },
    (_, index) => `${prefix}${index}`,
  );

describe("registry-wide count reads", () => {
  it("read votes in one query and keep only the keys asked for", async () => {
    const { db, statements } = recordingDb([
      { entry_key: "mcp:0", upvote_count: 4 },
      { entry_key: "mcp:not-asked", upvote_count: 9 },
    ]);
    const keys = many("mcp:");
    const counts = await queryVoteCounts(db, keys);
    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).not.toContain(" IN (");
    expect(counts["mcp:0"]).toBe(4);
    expect(counts["mcp:1"]).toBe(0);
    expect(counts).not.toHaveProperty("mcp:not-asked");
    expect(Object.keys(counts)).toHaveLength(keys.length);
    // The whole read is kept as one answer, which a refused read falls back to.
    expect(lastGoodVoteCounts(["mcp:0", "mcp:unknown"])).toEqual({
      "mcp:0": 4,
      "mcp:unknown": 0,
    });
  });

  it("read intent events in one windowed query", async () => {
    const { db, statements } = recordingDb([
      { entry_key: "mcp:0", event_type: "copy", count: 3 },
      { entry_key: "mcp:0", event_type: "not-a-type", count: 8 },
      { entry_key: "mcp:not-asked", event_type: "copy", count: 5 },
    ]);
    const counts = await queryIntentEventCounts(db, many("mcp:"), 7);
    expect(statements).toHaveLength(1);
    expect(statements[0]!.values).toEqual(["-7 days"]);
    expect(counts["mcp:0"]).toMatchObject({ copy: 3, open: 0 });
    expect(counts).not.toHaveProperty("mcp:not-asked");
  });

  it("read community signals in one query, matching kind and key", async () => {
    const { db, statements } = recordingDb([
      {
        target_kind: "entry",
        target_key: "entry:mcp/0",
        signal_type: "works",
        count: 2,
      },
      {
        target_kind: "tool",
        target_key: "entry:mcp/0",
        signal_type: "broken",
        count: 6,
      },
      {
        target_kind: "entry",
        target_key: "entry:mcp/0",
        signal_type: "bogus",
        count: 1,
      },
    ]);
    const targets = many("entry:mcp/").map((targetKey) => ({
      targetKind: "entry" as const,
      targetKey,
    }));
    const counts = await queryCommunitySignalCounts(db, targets);
    expect(statements).toHaveLength(1);
    expect(counts["entry:mcp/0"]).toEqual({ used: 0, works: 2, broken: 0 });
    expect(lastGoodCommunitySignalCounts([targets[0]!])["entry:mcp/0"]).toEqual(
      {
        used: 0,
        works: 2,
        broken: 0,
      },
    );
  });

  it("read the stars of all repositories in one query", async () => {
    const { db, statements } = recordingDb([
      { repo: "acme/0", stars: 7, status: "ok" },
      { repo: "acme/not-asked", stars: 9, status: "ok" },
    ]);
    const signals = await querySourceRepoSignals(db, many("Acme/"));
    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).not.toContain("WHERE");
    expect(statements[0]!.values).toEqual([]);
    expect([...signals.keys()]).toEqual(["acme/0"]);
    expect(signals.get("acme/0")).toMatchObject({ stars: 7, status: "ok" });
  });

  it("keep batching small key sets", async () => {
    const { db, statements } = recordingDb([]);
    await queryVoteCounts(db, ["mcp:a", "mcp:b"]);
    await querySourceRepoSignals(db, ["acme/a", "acme/b"]);
    expect(statements).toHaveLength(2);
    for (const { sql, values } of statements) {
      expect(sql).toContain(" IN (");
      expect(values).toHaveLength(2);
    }
  });
});
