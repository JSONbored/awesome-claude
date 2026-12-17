import { getSiteDb } from "@/lib/db";
import {
  buildEntryActivity,
  buildEntryMovers,
  queryEntryActivityRows,
  queryEntryMoverRows,
} from "@/lib/entry-activity-lib";

export * from "@/lib/entry-activity-lib";

function logReadFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes("no such table: intent_events") && !message.includes("SITE_DB")) {
    console.warn("[entry-activity] failed to read activity", error);
  }
}

/** One entry's activity, or an empty series when the site database is unavailable. */
export async function safeEntryActivity(entryKey: string, windowDays: number) {
  try {
    const db = getSiteDb();
    if (db) {
      const rows = await queryEntryActivityRows(db, entryKey, windowDays);
      return { available: true, activity: buildEntryActivity(rows, windowDays) };
    }
  } catch (error) {
    logReadFailure(error);
  }
  return { available: false, activity: buildEntryActivity([], windowDays) };
}

/** The directory's most used, rising and falling entries for a window. */
export async function safeEntryMovers(
  windowDays: number,
  limit: number,
  isListed: (entryKey: string) => boolean,
) {
  try {
    const db = getSiteDb();
    if (db) {
      const rows = await queryEntryMoverRows(db, windowDays);
      return { available: true, movers: buildEntryMovers(rows, windowDays, limit, isListed) };
    }
  } catch (error) {
    logReadFailure(error);
  }
  return { available: false, movers: buildEntryMovers([], windowDays, limit, isListed) };
}
