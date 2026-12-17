import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

const getSiteDbMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  getSiteDb: getSiteDbMock,
}));

import {
  ENTRY_ACTIVITY_DEFAULT_DAYS,
  activityDate,
  buildEntryActivity,
  buildEntryMovers,
  entryActivityChangePercent,
  entryActivityTrend,
  normalizeEntryActivityDays,
  queryEntryActivityRows,
  queryEntryMoverRows,
  safeEntryActivity,
  safeEntryMovers,
} from "@/lib/entry-activity";

const NOW = Date.parse("2026-12-16T12:00:00Z");

/** A real SQLite database behind the D1 interface, with the production table. */
function siteDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    fs.readFileSync(
      new URL("../apps/web/migrations/0004_intent_events.sql", import.meta.url),
      "utf8",
    ),
  );
  const insert = sqlite.prepare(
    `INSERT INTO intent_events (event_type, entry_key, session_id, created_at)
     VALUES (?, ?, ?, datetime('now', 'start of day', ?, '+1 hour'))`,
  );
  return {
    add(
      type: string,
      entryKey: string | null,
      session: string | null,
      daysAgo: number,
    ) {
      insert.run(type, entryKey, session, `-${daysAgo} days`);
    },
    db: {
      prepare: (query: string) => {
        const statement = sqlite.prepare(query);
        const bound = (values: unknown[]) => ({
          all: async () => ({ results: statement.all(...(values as never[])) }),
          run: async () => statement.run(...(values as never[])),
        });
        return { ...bound([]), bind: (...values: unknown[]) => bound(values) };
      },
    } as never,
  };
}

describe("activity windows and direction", () => {
  it("accepts only the offered windows", () => {
    expect(normalizeEntryActivityDays(7)).toBe(7);
    expect(normalizeEntryActivityDays("90")).toBe(90);
    expect(normalizeEntryActivityDays(14)).toBe(ENTRY_ACTIVITY_DEFAULT_DAYS);
    expect(normalizeEntryActivityDays(undefined)).toBe(
      ENTRY_ACTIVITY_DEFAULT_DAYS,
    );
  });

  it("names a direction only when there is enough activity", () => {
    expect(entryActivityTrend(2, 2)).toBe("quiet");
    expect(entryActivityTrend(5, 0)).toBe("rising");
    expect(entryActivityTrend(10, 8)).toBe("rising");
    expect(entryActivityTrend(10, 9)).toBe("steady");
    expect(entryActivityTrend(6, 8)).toBe("falling");
    expect(entryActivityTrend(-3, Number.NaN)).toBe("quiet");
  });

  it("reports change only against a base", () => {
    expect(entryActivityChangePercent(15, 10)).toBe(50);
    expect(entryActivityChangePercent(5, 10)).toBe(-50);
    expect(entryActivityChangePercent(5, 0)).toBeNull();
  });
});

describe("buildEntryActivity", () => {
  it("fills every day of the window and compares it with the days before", () => {
    const activity = buildEntryActivity(
      [
        { day: activityDate(NOW, 0), event_type: "copy", count: 3 },
        { day: activityDate(NOW, 0), event_type: "open", count: 2 },
        { day: activityDate(NOW, 6), event_type: "install", count: 1 },
        { day: activityDate(NOW, 7), event_type: "copy", count: 2 },
        { day: activityDate(NOW, 13), event_type: "download", count: 1 },
        { day: activityDate(NOW, 14), event_type: "copy", count: 50 },
        { day: activityDate(NOW, 1), event_type: "vote", count: 9 },
        { day: activityDate(NOW, 1), event_type: "copy", count: -4 },
      ],
      7,
      NOW,
    );
    expect(activity.windowDays).toBe(7);
    expect(activity.daily).toHaveLength(7);
    expect(activity.daily[0].date).toBe("2026-12-10");
    expect(activity.daily[6]).toEqual({
      date: "2026-12-16",
      copy: 3,
      open: 2,
      install: 0,
      download: 0,
      total: 5,
    });
    expect(activity.totals).toEqual({
      copy: 3,
      open: 2,
      install: 1,
      download: 0,
    });
    expect(activity.total).toBe(6);
    expect(activity.previousTotal).toBe(3);
    expect(activity.trend).toBe("rising");
  });

  it("returns a quiet, zero-filled series without rows", () => {
    const activity = buildEntryActivity([], 12, NOW);
    expect(activity.windowDays).toBe(30);
    expect(activity.daily).toHaveLength(30);
    expect(activity.total).toBe(0);
    expect(activity.trend).toBe("quiet");
  });
});

describe("buildEntryMovers", () => {
  const rows = [
    { entry_key: "mcp:a", current: 40, previous: 10 },
    { entry_key: "mcp:b", current: 12, previous: 30 },
    { entry_key: "rules:c", current: 9, previous: 9 },
    { entry_key: "mcp:gone", current: 99, previous: 0 },
    { entry_key: "mcp:quiet", current: 1, previous: 0 },
    { entry_key: "mcp:empty", current: 0, previous: 0 },
    { entry_key: "", current: 5, previous: 5 },
  ];

  it("lists the most used, the largest gains and the largest losses", () => {
    const movers = buildEntryMovers(rows, 7, 10, (key) => key !== "mcp:gone");
    expect(movers.popular.map((mover) => mover.entryKey)).toEqual([
      "mcp:a",
      "mcp:b",
      "rules:c",
      "mcp:quiet",
    ]);
    expect(movers.rising).toEqual([
      {
        entryKey: "mcp:a",
        current: 40,
        previous: 10,
        trend: "rising",
        changePercent: 300,
      },
    ]);
    expect(movers.falling.map((mover) => mover.entryKey)).toEqual(["mcp:b"]);
  });

  it("bounds the list size", () => {
    expect(buildEntryMovers(rows, 7, 1).popular).toHaveLength(1);
    expect(buildEntryMovers(rows, 7, 0).popular.length).toBeGreaterThan(1);
  });
});

describe("activity queries", () => {
  it("counts a session once per action per day and ignores other entries and votes", async () => {
    const site = siteDb();
    site.add("copy", "mcp:a", "s1", 0);
    site.add("copy", "mcp:a", "s1", 0);
    site.add("copy", "mcp:a", "s2", 0);
    site.add("copy", "mcp:a", null, 0);
    site.add("copy", "mcp:a", null, 0);
    site.add("open", "mcp:a", "s1", 0);
    site.add("copy", "mcp:a", "s1", 1);
    site.add("vote", "mcp:a", "s1", 0);
    site.add("copy", "mcp:b", "s1", 0);
    site.add("copy", "mcp:a", "s1", 13);
    site.add("copy", "mcp:a", "s1", 14);

    const rows = await queryEntryActivityRows(site.db, "mcp:a", 7);
    const activity = buildEntryActivity(rows, 7);
    expect(activity.totals).toEqual({
      copy: 5,
      open: 1,
      install: 0,
      download: 0,
    });
    expect(activity.daily[6].copy).toBe(4);
    expect(activity.daily[5].copy).toBe(1);
    expect(activity.previousTotal).toBe(1);
  });

  it("compares every entry's window with the one before", async () => {
    const site = siteDb();
    for (const session of ["s1", "s2", "s3", "s4", "s5", "s6"])
      site.add("copy", "mcp:a", session, 2);
    site.add("copy", "mcp:a", "s1", 9);
    for (const session of ["s1", "s2", "s3", "s4", "s5"])
      site.add("open", "mcp:b", session, 10);
    site.add("open", "mcp:b", "s1", 1);
    site.add("copy", null, "s1", 1);
    site.add("copy", "mcp:old", "s1", 14);

    const rows = await queryEntryMoverRows(site.db, 7);
    const byKey = Object.fromEntries(rows.map((row) => [row.entry_key, row]));
    expect(byKey["mcp:a"]).toMatchObject({ current: 6, previous: 1 });
    expect(byKey["mcp:b"]).toMatchObject({ current: 1, previous: 5 });
    expect(byKey["mcp:old"]).toBeUndefined();

    const movers = buildEntryMovers(rows, 7);
    expect(movers.rising.map((mover) => mover.entryKey)).toEqual(["mcp:a"]);
    expect(movers.falling.map((mover) => mover.entryKey)).toEqual(["mcp:b"]);
  });
});

describe("safe readers", () => {
  beforeEach(() => {
    getSiteDbMock.mockReset();
  });

  it("read from the site database when it is bound", async () => {
    const site = siteDb();
    site.add("install", "mcp:a", "s1", 0);
    getSiteDbMock.mockReturnValue(site.db);

    const entry = await safeEntryActivity("mcp:a", 7);
    expect(entry.available).toBe(true);
    expect(entry.activity.totals.install).toBe(1);

    const board = await safeEntryMovers(7, 5, () => true);
    expect(board.available).toBe(true);
    expect(board.movers.popular.map((mover) => mover.entryKey)).toEqual([
      "mcp:a",
    ]);
  });

  it("return empty activity when the database is missing or fails", async () => {
    getSiteDbMock.mockReturnValue(null);
    expect((await safeEntryActivity("mcp:a", 7)).available).toBe(false);
    expect((await safeEntryMovers(7, 5, () => true)).movers.popular).toEqual(
      [],
    );

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getSiteDbMock.mockImplementation(() => {
      throw new Error("no such table: intent_events");
    });
    expect((await safeEntryActivity("mcp:a", 30)).activity.daily).toHaveLength(
      30,
    );
    expect(warn).not.toHaveBeenCalled();

    getSiteDbMock.mockImplementation(() => {
      throw new Error("D1_ERROR: network failure");
    });
    expect((await safeEntryMovers(7, 5, () => true)).available).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
