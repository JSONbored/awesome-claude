import { getSiteDb } from "@/lib/db";
import { lastGood, rememberGood } from "@/lib/last-good";
import { loadSponsors, sponsorSnapshots } from "@/lib/sponsor-lib";
import {
  isMissingBriefIssuesInfra,
  parseBriefIssueRow,
  type BriefIssue,
  type BriefIssueRow,
  type BriefIssueStatus,
} from "@/lib/brief-issues-lib";

export type { BriefIssue, BriefIssueRow, BriefIssueStatus };

type BriefDelivery = { broadcast_id: string; send_claimed_at: string | null };

// The public pages (/brief, /brief/<n>, the sitemap) read published issues. When D1 refuses a query (its daily
// free-tier read limit, error 7500, or an outage) they show the last issues read (lib/last-good.ts), or none,
// instead of answering 500; the maintainer and cron paths below still surface every fault.
function publicReadFailed(reader: string, error: unknown) {
  if (isMissingBriefIssuesInfra(error)) return;
  console.warn(
    `[brief-issues] ${reader} unavailable`,
    error instanceof Error ? error.message : String(error),
  );
}

/**
 * Persist a freshly generated weekly brief as a draft. Idempotent on the
 * period (a re-fired generation cron will not burn a second issue number or
 * overwrite an already-reviewed issue). Returns true when a row was written.
 */
export async function upsertBriefDraft(input: {
  slug: string;
  periodThrough: string;
  payload: unknown;
  generatedAt: string;
}): Promise<boolean> {
  const db = getSiteDb();
  if (!db) return false;
  try {
    const result = await db
      .prepare(
        `INSERT INTO brief_issues (slug, period_through, payload, status, generated_at)
         VALUES (?, ?, ?, 'draft', ?)
         ON CONFLICT(period_through) DO NOTHING`,
      )
      .bind(input.slug, input.periodThrough, JSON.stringify(input.payload), input.generatedAt)
      .run();
    return Boolean(result?.meta?.changes);
  } catch (error) {
    if (isMissingBriefIssuesInfra(error)) return false;
    throw error;
  }
}

export async function getLatestPublishedBrief(): Promise<BriefIssue | null> {
  const db = getSiteDb();
  if (!db) return null;
  try {
    const row = await db
      .prepare(
        `SELECT * FROM brief_issues
         WHERE status IN ('approved', 'sent')
         ORDER BY period_through DESC LIMIT 1`,
      )
      .bind()
      .first<BriefIssueRow>();
    return rememberGood("briefs:latest", parseBriefIssueRow(row));
  } catch (error) {
    publicReadFailed("getLatestPublishedBrief", error);
    return lastGood<BriefIssue | null>("briefs:latest") ?? null;
  }
}

export async function getBriefByNumber(number: number): Promise<BriefIssue | null> {
  const db = getSiteDb();
  if (!db || !Number.isInteger(number)) return null;
  try {
    const row = await db
      .prepare(
        `SELECT * FROM brief_issues
         WHERE number = ? AND status IN ('approved', 'sent') LIMIT 1`,
      )
      .bind(number)
      .first<BriefIssueRow>();
    return rememberGood(`briefs:number:${number}`, parseBriefIssueRow(row));
  } catch (error) {
    publicReadFailed("getBriefByNumber", error);
    return lastGood<BriefIssue | null>(`briefs:number:${number}`) ?? null;
  }
}

/** Published issues for the /brief archive list + sitemap. */
export async function listPublishedBriefs(limit = 24): Promise<BriefIssue[]> {
  const db = getSiteDb();
  if (!db) return [];
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM brief_issues
         WHERE status IN ('approved', 'sent')
         ORDER BY period_through DESC LIMIT ?`,
      )
      .bind(Math.max(1, Math.min(limit, 100)))
      .all<BriefIssueRow>();
    return rememberGood(
      `briefs:list:${limit}`,
      (results ?? [])
        .map(parseBriefIssueRow)
        .filter((issue): issue is BriefIssue => issue !== null),
    );
  } catch (error) {
    publicReadFailed("listPublishedBriefs", error);
    return lastGood<BriefIssue[]>(`briefs:list:${limit}`) ?? [];
  }
}

/** The most recent draft awaiting review (for the maintainer preview email). */
export async function getLatestDraft(): Promise<BriefIssue | null> {
  const db = getSiteDb();
  if (!db) return null;
  try {
    const row = await db
      .prepare(
        `SELECT * FROM brief_issues
         WHERE status = 'draft' ORDER BY period_through DESC LIMIT 1`,
      )
      .bind()
      .first<BriefIssueRow>();
    return parseBriefIssueRow(row);
  } catch (error) {
    if (isMissingBriefIssuesInfra(error)) return null;
    throw error;
  }
}

export async function hasBriefPreviewReceipt(number: number): Promise<boolean> {
  const db = getSiteDb();
  if (!db) return false;
  const row = await db
    .prepare("SELECT 1 FROM brief_preview_receipts WHERE issue_number = ?")
    .bind(number)
    .first();
  return row !== null;
}

/** Repeated provider acceptance keeps the original receipt and timestamp. */
export async function saveBriefPreviewReceipt(number: number, messageId: string): Promise<void> {
  const db = getSiteDb();
  if (!db) return;
  await db
    .prepare(
      `INSERT INTO brief_preview_receipts (issue_number, message_id)
       VALUES (?, ?) ON CONFLICT(issue_number) DO NOTHING`,
    )
    .bind(number, messageId)
    .run();
}

/**
 * Approve a draft and schedule its send. Only a `draft` can be approved (so a
 * replayed approval link can't reschedule an already-sent issue). Returns true
 * when a row transitioned to `approved`.
 *
 * The sponsor booked for the send slot is stored with the payload, so the
 * audience email and the /brief archive show the sponsor that ran in this issue
 * even after its booking ends. No booking stores null and the issue has no block.
 */
export async function approveBrief(
  number: number,
  scheduledSendAt: string,
  note = "",
): Promise<boolean> {
  const db = getSiteDb();
  if (!db || !Number.isInteger(number)) return false;
  // Optional maintainer note, merged into the payload so the audience send and
  // the public /brief render it. Bounded; empty leaves the payload unchanged.
  const trimmedNote = String(note ?? "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, 600);
  const sendAt = new Date(scheduledSendAt);
  try {
    const sponsors = Number.isFinite(sendAt.getTime())
      ? sponsorSnapshots(await loadSponsors(db, sendAt))
      : [];
    const result = await db
      .prepare(
        `UPDATE brief_issues
         SET status = 'approved', scheduled_send_at = ?, approved_at = ?,
             payload = json_set(payload, '$.note', ?, '$.sponsors', json(?)),
             updated_at = CURRENT_TIMESTAMP
         WHERE number = ? AND status = 'draft'`,
      )
      .bind(
        scheduledSendAt,
        new Date().toISOString(),
        trimmedNote,
        JSON.stringify(sponsors),
        number,
      )
      .run();
    return Boolean(result?.meta?.changes);
  } catch (error) {
    if (isMissingBriefIssuesInfra(error)) return false;
    throw error;
  }
}

/** Approved issues whose scheduled send time has arrived (for the send cron). */
export async function getDueApprovedBriefs(nowIso: string): Promise<BriefIssue[]> {
  const db = getSiteDb();
  if (!db) return [];
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM brief_issues
         WHERE status = 'approved' AND scheduled_send_at IS NOT NULL
           AND scheduled_send_at <= ?
         ORDER BY period_through ASC LIMIT 5`,
      )
      .bind(nowIso)
      .all<BriefIssueRow>();
    return (results ?? [])
      .map(parseBriefIssueRow)
      .filter((issue): issue is BriefIssue => issue !== null);
  } catch (error) {
    if (isMissingBriefIssuesInfra(error)) return [];
    throw error;
  }
}

export async function getBriefDelivery(number: number): Promise<BriefDelivery | null> {
  const db = getSiteDb();
  if (!db) return null;
  return db
    .prepare("SELECT broadcast_id, send_claimed_at FROM brief_deliveries WHERE issue_number = ?")
    .bind(number)
    .first<BriefDelivery>();
}

/** Reuse the winning provider draft if two cron invocations prepare the same issue. */
export async function saveBriefDelivery(
  number: number,
  broadcastId: string,
): Promise<BriefDelivery | null> {
  const db = getSiteDb();
  if (!db) return null;
  return db
    .prepare(
      `INSERT INTO brief_deliveries (issue_number, broadcast_id)
       SELECT number, ?2 FROM brief_issues WHERE number = ?1 AND status = 'approved'
       ON CONFLICT(issue_number) DO UPDATE SET broadcast_id = brief_deliveries.broadcast_id
       RETURNING broadcast_id, send_claimed_at`,
    )
    .bind(number, broadcastId)
    .first<BriefDelivery>();
}

/** Only one invocation may request delivery for the approved issue's recorded draft. */
export async function claimBriefDelivery(number: number): Promise<boolean> {
  const db = getSiteDb();
  if (!db) return false;
  const result = await db
    .prepare(
      `UPDATE brief_deliveries SET send_claimed_at = CURRENT_TIMESTAMP
       WHERE issue_number = ?1 AND send_claimed_at IS NULL
         AND EXISTS (SELECT 1 FROM brief_issues WHERE number = ?1 AND status = 'approved')`,
    )
    .bind(number)
    .run();
  return Boolean(result.meta?.changes);
}

/** Allow another scheduled attempt only after the provider explicitly rejected this send. */
export async function releaseBriefDeliveryClaim(
  number: number,
  broadcastId: string,
): Promise<void> {
  const db = getSiteDb();
  if (!db) return;
  await db
    .prepare(
      `UPDATE brief_deliveries SET send_claimed_at = NULL
       WHERE issue_number = ?1 AND broadcast_id = ?2 AND send_claimed_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM brief_issues WHERE number = ?1 AND status = 'approved')`,
    )
    .bind(number, broadcastId)
    .run();
}

/** Record completion after the provider reports that an approved issue was sent. */
export async function markBriefSent(number: number): Promise<boolean> {
  const db = getSiteDb();
  if (!db || !Number.isInteger(number)) return false;
  try {
    const result = await db
      .prepare(
        `UPDATE brief_issues
         SET status = 'sent', sent_at = ?, updated_at = CURRENT_TIMESTAMP
         WHERE number = ? AND status = 'approved'`,
      )
      .bind(new Date().toISOString(), number)
      .run();
    return Boolean(result?.meta?.changes);
  } catch (error) {
    if (isMissingBriefIssuesInfra(error)) return false;
    throw error;
  }
}
