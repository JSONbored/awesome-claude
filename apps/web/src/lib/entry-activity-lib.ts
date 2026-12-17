/**
 * Public activity for an entry: how often visitors copied, opened, installed
 * or downloaded it on each of the last days, and whether that is rising or
 * falling against the days before.
 *
 * The numbers come from `intent_events`, which any visitor can write without
 * signing in. They are shown as what they are and never rank anything:
 * ordering stays with trending-momentum-lib.ts, which uses only facts no
 * visitor can move. To blunt a single visitor repeating an action, one session
 * counts once per action per day.
 *
 * `D1DatabaseLike` is a type-only import so this module stays out of the
 * server-only binding code and can be used by the browser for its types.
 */

import type { D1DatabaseLike } from "@/lib/db";

export const ENTRY_ACTIVITY_TYPES = ["copy", "open", "install", "download"] as const;
export type EntryActivityType = (typeof ENTRY_ACTIVITY_TYPES)[number];

export const ENTRY_ACTIVITY_WINDOWS = [7, 30, 90] as const;
export const ENTRY_ACTIVITY_DEFAULT_DAYS = 30;
/** Below this many actions across both periods, a direction says nothing. */
export const ENTRY_ACTIVITY_MIN_ACTIONS = 5;
/** A period must differ from the one before by this share to count as a move. */
export const ENTRY_ACTIVITY_MOVE_RATIO = 0.25;

export type EntryActivityTrend = "rising" | "steady" | "falling" | "quiet";
export type EntryActivityCounts = Record<EntryActivityType, number>;
export type EntryActivityDay = EntryActivityCounts & { date: string; total: number };

export type EntryActivity = {
  windowDays: number;
  /** One item per day, oldest first, with zeroes for days without activity. */
  daily: EntryActivityDay[];
  totals: EntryActivityCounts;
  total: number;
  /** The same number of days immediately before the window. */
  previousTotal: number;
  trend: EntryActivityTrend;
};

export type EntryActivityRow = { day: string; event_type: string; count: number };

const DAY_MS = 86_400_000;

function zeroCounts(): EntryActivityCounts {
  return { copy: 0, open: 0, install: 0, download: 0 };
}

function isActivityType(value: string): value is EntryActivityType {
  return (ENTRY_ACTIVITY_TYPES as readonly string[]).includes(value);
}

/** The window to use for a requested number of days: one of the allowed windows. */
export function normalizeEntryActivityDays(value: unknown): number {
  const days = Number(value);
  return (ENTRY_ACTIVITY_WINDOWS as readonly number[]).includes(days)
    ? days
    : ENTRY_ACTIVITY_DEFAULT_DAYS;
}

/** The UTC date (`YYYY-MM-DD`) a number of days before `nowMs`. */
export function activityDate(nowMs: number, daysAgo: number): string {
  return new Date(nowMs - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Direction of a period against the one before it. `quiet` when there is too
 * little activity for a direction to mean anything.
 */
export function entryActivityTrend(current: number, previous: number): EntryActivityTrend {
  const now = Math.max(0, Number(current) || 0);
  const before = Math.max(0, Number(previous) || 0);
  if (now + before < ENTRY_ACTIVITY_MIN_ACTIONS) return "quiet";
  if (before === 0) return "rising";
  const change = (now - before) / before;
  if (change >= ENTRY_ACTIVITY_MOVE_RATIO) return "rising";
  if (change <= -ENTRY_ACTIVITY_MOVE_RATIO) return "falling";
  return "steady";
}

/** Percent change against the previous period, or null when there is no base. */
export function entryActivityChangePercent(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * Turns per-day rows covering twice the window into the window's daily series
 * and the comparison with the days before it.
 */
export function buildEntryActivity(
  rows: readonly EntryActivityRow[],
  windowDays: number = ENTRY_ACTIVITY_DEFAULT_DAYS,
  nowMs: number = Date.now(),
): EntryActivity {
  const days = normalizeEntryActivityDays(windowDays);
  const daily: EntryActivityDay[] = [];
  const byDate = new Map<string, EntryActivityDay>();
  for (let daysAgo = days - 1; daysAgo >= 0; daysAgo -= 1) {
    const day = { date: activityDate(nowMs, daysAgo), ...zeroCounts(), total: 0 };
    daily.push(day);
    byDate.set(day.date, day);
  }
  const previousFrom = activityDate(nowMs, days * 2 - 1);
  const windowFrom = daily[0].date;

  const totals = zeroCounts();
  let total = 0;
  let previousTotal = 0;
  for (const row of rows) {
    const count = Math.max(0, Math.floor(Number(row.count) || 0));
    if (!count || !isActivityType(row.event_type)) continue;
    const day = byDate.get(row.day);
    if (day) {
      day[row.event_type] += count;
      day.total += count;
      totals[row.event_type] += count;
      total += count;
    } else if (row.day >= previousFrom && row.day < windowFrom) {
      previousTotal += count;
    }
  }

  return {
    windowDays: days,
    daily,
    totals,
    total,
    previousTotal,
    trend: entryActivityTrend(total, previousTotal),
  };
}

const TYPE_PLACEHOLDERS = ENTRY_ACTIVITY_TYPES.map(() => "?").join(", ");

/** Reads one entry's per-day activity for twice the window. */
export async function queryEntryActivityRows(
  db: D1DatabaseLike,
  entryKey: string,
  windowDays: number,
): Promise<EntryActivityRow[]> {
  const days = normalizeEntryActivityDays(windowDays);
  const { results } = await db
    .prepare(
      `SELECT date(created_at) AS day,
              event_type,
              COUNT(DISTINCT COALESCE(session_id, 'row:' || id)) AS count
       FROM intent_events
       WHERE entry_key = ?
         AND event_type IN (${TYPE_PLACEHOLDERS})
         AND created_at >= datetime('now', 'start of day', ?)
       GROUP BY day, event_type`,
    )
    .bind(entryKey, ...ENTRY_ACTIVITY_TYPES, `-${days * 2 - 1} days`)
    .all<EntryActivityRow>();
  return results || [];
}

export type EntryMoverRow = { entry_key: string; current: number; previous: number };

export type EntryMover = {
  entryKey: string;
  current: number;
  previous: number;
  trend: EntryActivityTrend;
  changePercent: number | null;
};

export type EntryMovers = {
  windowDays: number;
  /** Most activity in the window. */
  popular: EntryMover[];
  /** Largest gains against the period before. */
  rising: EntryMover[];
  /** Largest losses against the period before. */
  falling: EntryMover[];
};

/** Ranks entries by activity in a window and by their change against the one before. */
export function buildEntryMovers(
  rows: readonly EntryMoverRow[],
  windowDays: number,
  limit = 10,
  isListed: (entryKey: string) => boolean = () => true,
): EntryMovers {
  const movers: EntryMover[] = [];
  for (const row of rows) {
    const entryKey = String(row.entry_key || "");
    if (!entryKey || !isListed(entryKey)) continue;
    const current = Math.max(0, Math.floor(Number(row.current) || 0));
    const previous = Math.max(0, Math.floor(Number(row.previous) || 0));
    if (!current && !previous) continue;
    movers.push({
      entryKey,
      current,
      previous,
      trend: entryActivityTrend(current, previous),
      changePercent: entryActivityChangePercent(current, previous),
    });
  }
  const byKey = (left: EntryMover, right: EntryMover) =>
    left.entryKey.localeCompare(right.entryKey);
  const size = Math.max(1, Math.min(50, Math.floor(limit) || 10));
  return {
    windowDays: normalizeEntryActivityDays(windowDays),
    popular: movers
      .filter((mover) => mover.current > 0)
      .sort((left, right) => right.current - left.current || byKey(left, right))
      .slice(0, size),
    rising: movers
      .filter((mover) => mover.trend === "rising")
      .sort(
        (left, right) =>
          right.current - right.previous - (left.current - left.previous) || byKey(left, right),
      )
      .slice(0, size),
    falling: movers
      .filter((mover) => mover.trend === "falling")
      .sort(
        (left, right) =>
          left.current - left.previous - (right.current - right.previous) || byKey(left, right),
      )
      .slice(0, size),
  };
}

/** Reads every entry's activity in the window and in the period before it. */
export async function queryEntryMoverRows(
  db: D1DatabaseLike,
  windowDays: number,
): Promise<EntryMoverRow[]> {
  const days = normalizeEntryActivityDays(windowDays);
  const visit =
    "COALESCE(session_id, 'row:' || id) || ':' || event_type || ':' || date(created_at)";
  const { results } = await db
    .prepare(
      `SELECT entry_key,
              COUNT(DISTINCT CASE WHEN created_at >= datetime('now', 'start of day', ?)
                                  THEN ${visit} END) AS current,
              COUNT(DISTINCT CASE WHEN created_at < datetime('now', 'start of day', ?)
                                  THEN ${visit} END) AS previous
       FROM intent_events
       WHERE entry_key IS NOT NULL
         AND event_type IN (${TYPE_PLACEHOLDERS})
         AND created_at >= datetime('now', 'start of day', ?)
       GROUP BY entry_key`,
    )
    .bind(
      `-${days - 1} days`,
      `-${days - 1} days`,
      ...ENTRY_ACTIVITY_TYPES,
      `-${days * 2 - 1} days`,
    )
    .all<EntryMoverRow>();
  return results || [];
}
