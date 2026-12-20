import { getSiteDb, type D1DatabaseLike } from "@/lib/db";
import { lastGood, rememberGood } from "@/lib/last-good";
import {
  buildStatusReport,
  statusDays,
  type StatusDayRow,
  type StatusIncidentRow,
  type StatusReport,
} from "@/lib/status-lib";

const CACHE_MS = 60_000;
const KEY = "status-report";
let cached: { at: number; report: StatusReport } | null = null;

/**
 * The status report, read from D1 at most once a minute per isolate. When D1 refuses the query (its daily read
 * limit, an outage, or the tables not migrated yet) the page shows the last report read, or an empty one.
 */
export async function loadStatusReport(
  now: Date = new Date(),
  db: D1DatabaseLike | null = getSiteDb(),
): Promise<StatusReport> {
  if (cached && now.getTime() - cached.at < CACHE_MS) return cached.report;
  if (!db) return lastGood<StatusReport>(KEY) ?? buildStatusReport([], [], now);
  try {
    const since = statusDays(now)[0];
    const [days, incidents] = await Promise.all([
      db
        .prepare(
          "SELECT day, service, checks, failures, latency_ms_total, last_checked_at, last_ok FROM status_checks_daily WHERE day >= ?",
        )
        .bind(since)
        .all<StatusDayRow>(),
      db
        .prepare(
          "SELECT id, service, started_at, resolved_at, detail FROM status_incidents WHERE started_at >= ? ORDER BY started_at DESC LIMIT 50",
        )
        .bind(since)
        .all<StatusIncidentRow>(),
    ]);
    const report = buildStatusReport(days.results, incidents.results, now);
    cached = { at: now.getTime(), report };
    return rememberGood(KEY, report);
  } catch {
    return lastGood<StatusReport>(KEY) ?? buildStatusReport([], [], now);
  }
}

/** Forget the cached report (tests). */
export function forgetStatusReport() {
  cached = null;
}
