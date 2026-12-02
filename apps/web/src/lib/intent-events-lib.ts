// `D1DatabaseLike` is imported as a type only: `queryIntentEventCounts` receives
// its database as an argument, so this module must not pull `@/lib/db` (and
// through it `cloudflare-env.server`) into the browser bundle. The client
// reaches this file via `intent-event-client.ts` for `normalizeIntentEntryKey`.
import type { D1DatabaseLike } from "@/lib/db";
import { chunk, D1_WHOLE_TABLE_KEY_THRESHOLD, inPlaceholders } from "@/lib/d1-batch";

export const INTENT_EVENT_TYPES = ["copy", "open", "install", "download", "vote"] as const;
export const INTENT_EVENT_WINDOW_DAYS = 30;
export const ZERO_INTENT_EVENT_COUNTS = {
  copy: 0,
  open: 0,
  install: 0,
  download: 0,
  vote: 0,
};

export type IntentEventType = (typeof INTENT_EVENT_TYPES)[number];
export type IntentEventCounts = Record<IntentEventType, number>;

type IntentEventRow = {
  entry_key: string;
  event_type: IntentEventType;
  count: number;
};

export function normalizeIntentEventType(value: unknown) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return (INTENT_EVENT_TYPES as readonly string[]).includes(normalized)
    ? (normalized as IntentEventType)
    : "";
}

export function normalizeIntentEntryKey(value: unknown) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return /^[a-z0-9-]+:[a-z0-9-]+$/.test(normalized) ? normalized : "";
}

/**
 * Session ids are opaque correlation tokens, so only the URL-safe base64
 * alphabet is persisted — the same alphabet the entry-signals client id uses.
 * This keeps free text out of `intent_events.session_id`: emails, URLs, JWTs
 * (dot-separated), JSON, and whitespace all fail the pattern.
 */
const INTENT_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Normalize a caller-supplied session id. Returns the trimmed id when it is an
 * opaque token of at most 128 characters, otherwise "" — which the intent-event
 * route stores as NULL, so an event with an unusable session id is still
 * recorded rather than rejected.
 */
export function normalizeIntentSessionId(value: unknown) {
  const normalized = String(value ?? "").trim();
  return INTENT_SESSION_ID_PATTERN.test(normalized) ? normalized : "";
}

export function getFallbackIntentEventCounts(keys: string[]) {
  const counts: Record<string, IntentEventCounts> = {};
  for (const key of keys) counts[key] = { ...ZERO_INTENT_EVENT_COUNTS };
  return counts;
}

export async function queryIntentEventCounts(
  db: D1DatabaseLike,
  keys: string[],
  windowDays = INTENT_EVENT_WINDOW_DAYS,
) {
  const uniqueKeys = [...new Set(keys.filter(Boolean))];
  const counts = getFallbackIntentEventCounts(uniqueKeys);
  if (!uniqueKeys.length) return counts;

  if (uniqueKeys.length > D1_WHOLE_TABLE_KEY_THRESHOLD) {
    const { results } = await db
      .prepare(
        `SELECT entry_key, event_type, COUNT(*) AS count
         FROM intent_events
         WHERE created_at >= datetime('now', ?)
         GROUP BY entry_key, event_type`,
      )
      .bind(`-${Math.max(1, windowDays)} days`)
      .all<IntentEventRow>();
    for (const row of results || []) {
      if (!(row.entry_key in counts) || !INTENT_EVENT_TYPES.includes(row.event_type)) continue;
      counts[row.entry_key][row.event_type] = Number(row.count) || 0;
    }
    return counts;
  }

  for (const batch of chunk(uniqueKeys)) {
    const placeholders = inPlaceholders(batch.length);
    const { results } = await db
      .prepare(
        `SELECT entry_key, event_type, COUNT(*) AS count
         FROM intent_events
         WHERE entry_key IN (${placeholders})
           AND created_at >= datetime('now', ?)
         GROUP BY entry_key, event_type`,
      )
      .bind(...batch, `-${Math.max(1, windowDays)} days`)
      .all<IntentEventRow>();

    for (const row of results || []) {
      if (!INTENT_EVENT_TYPES.includes(row.event_type)) continue;
      counts[row.entry_key] = counts[row.entry_key] || {
        ...ZERO_INTENT_EVENT_COUNTS,
      };
      counts[row.entry_key][row.event_type] = Number(row.count) || 0;
    }
  }

  return counts;
}
