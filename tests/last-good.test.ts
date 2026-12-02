import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAllGood, lastGood, rememberGood } from "@/lib/last-good";

// Public D1 readers answer with what they last read while D1 refuses (its free-tier daily read limit, error 7500).
const db = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("@/lib/db", () => ({ getSiteDb: () => db.current }));

function d1(rows: Record<string, unknown>[] | Error) {
  const answer = async () => {
    if (rows instanceof Error) throw rows;
    return { results: rows };
  };
  return {
    prepare() {
      return {
        bind() {
          return {
            all: answer,
            first: async () => {
              if (rows instanceof Error) throw rows;
              return rows[0] ?? null;
            },
            run: async () => ({ success: true }),
          };
        },
      };
    },
  };
}

const refused = new Error(
  "D1_ERROR: exceeded D1's free tier daily row read limit (7500)",
);

beforeEach(() => {
  forgetAllGood();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("last-good answers", () => {
  it("keeps the newest answer per key and drops the oldest past its bound", () => {
    expect(lastGood("a")).toBeUndefined();
    rememberGood("a", 1);
    rememberGood("a", 2);
    expect(lastGood("a")).toBe(2);
    for (let index = 0; index < 2001; index += 1)
      rememberGood(`k${index}`, index);
    expect(lastGood("a")).toBeUndefined();
    expect(lastGood("k2000")).toBe(2000);
  });

  it("vote counts fall back to the last counts read, then 0", async () => {
    const votes = await import("@/lib/votes");
    db.current = d1([{ entry_key: "mcp/a", upvote_count: 7 }]);
    expect(await votes.safeVoteCounts(["mcp/a"])).toEqual({
      available: true,
      counts: { "mcp/a": 7 },
    });
    db.current = d1(refused);
    expect(await votes.safeVoteCounts(["mcp/a", "mcp/b"])).toEqual({
      available: false,
      counts: { "mcp/a": 7, "mcp/b": 0 },
    });
  });

  it("community signal counts fall back to the last counts read, then zeros", async () => {
    const signals = await import("@/lib/community-signals");
    const target = { targetKind: "entry" as const, targetKey: "entry:mcp/a" };
    db.current = d1([
      {
        target_kind: "entry",
        target_key: "entry:mcp/a",
        signal_type: "used",
        count: 3,
      },
    ]);
    const fresh = await signals.safeCommunitySignalCounts([target]);
    expect(fresh.available).toBe(true);
    expect(fresh.counts["entry:mcp/a"]).toMatchObject({ used: 3 });
    db.current = d1(refused);
    const kept = await signals.safeCommunitySignalCounts([target]);
    expect(kept.available).toBe(false);
    expect(kept.counts).toEqual(fresh.counts);
  });

  it("the job board and published briefs answer with what they last read", async () => {
    const briefs = await import("@/lib/brief-issues.server");
    const row = {
      number: 3,
      slug: "weekly-brief-2026-11-27",
      period_through: "2026-11-27",
      payload: "{}",
      status: "sent",
      generated_at: "2026-11-27T14:00:00.000Z",
      scheduled_send_at: null,
      approved_at: null,
      sent_at: null,
    };
    db.current = d1([row]);
    const listed = await briefs.listPublishedBriefs();
    expect(listed).toHaveLength(1);
    expect(await briefs.getBriefByNumber(3)).toMatchObject({ number: 3 });
    expect(await briefs.getLatestPublishedBrief()).toMatchObject({ number: 3 });
    db.current = d1(refused);
    expect(await briefs.listPublishedBriefs()).toEqual(listed);
    expect(await briefs.getBriefByNumber(3)).toMatchObject({ number: 3 });
    expect(await briefs.getLatestPublishedBrief()).toMatchObject({ number: 3 });
    expect(await briefs.getBriefByNumber(4)).toBeNull();
  });
});
