import { safeEmailSchema } from "@/lib/api/listing-lead-schema";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { getSiteDb } from "@/lib/db";
import { escapeHtml } from "@/lib/newsletter-emails-lib";
import { DEFAULT_RESEND_FROM, submitResendEmail } from "@/lib/newsletter-send.server";
import type { ResendEvent } from "@/lib/newsletter-webhook-lib";

type Notice = {
  id: number;
  created_at: string;
  tier_interest: string;
  listing_title: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  website_url: string | null;
  message: string | null;
};

function inboxMessage(rows: Notice[]) {
  const subject =
    rows.length === 1
      ? `HeyClaude listing inquiry #${rows[0].id}`
      : `HeyClaude listing inquiries (${rows.length})`;
  const text = [
    "Submitted through the website. Contact details and claims are unverified.",
    ...rows.map((row) =>
      [
        `#${row.id} · ${row.created_at} UTC · ${row.tier_interest}`,
        row.listing_title,
        row.company_name,
        `${row.contact_name} <${row.contact_email}>`,
        row.website_url,
        row.message,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  ].join("\n\n──────────\n\n");
  return {
    subject,
    text,
    html: `<pre style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(text)}</pre>`,
  };
}

// A notice never shares recipients or delivery state with the submitter acknowledgment.
export async function sendListingNotice() {
  const apiKey = getEnvString("RESEND_API_KEY");
  const db = getSiteDb();
  if (!apiKey || !db) return;
  const next = await db
    .prepare(
      `SELECT n.batch, c.recipient FROM listing_inbox_notices n
     JOIN listing_inbox_config c ON c.id = 1
     WHERE n.state = 'pending'
     ORDER BY n.last_attempt, n.lead_id LIMIT 1`,
    )
    .bind()
    .first<{ batch: string; recipient: string }>();
  if (!next) return;
  const to = safeEmailSchema.parse(next.recipient);
  const batch = next.batch;
  // Concurrent invocations use the same provider key. Stop before its 24-hour expiry.
  const claim = await db
    .prepare(
      `UPDATE listing_inbox_notices
     SET state = CASE WHEN first_attempt <= datetime('now', '-18 hours') OR attempts >= 8
                      THEN 'review' ELSE 'pending' END,
         first_attempt = coalesce(first_attempt, CURRENT_TIMESTAMP),
         last_attempt = CURRENT_TIMESTAMP, attempts = attempts + 1
     WHERE batch = ? AND state = 'pending'
       AND (last_attempt IS NULL OR last_attempt <= datetime('now', '-5 minutes'))
     RETURNING state`,
    )
    .bind(batch)
    .first<{ state: string }>();
  if (!claim || claim.state !== "pending") return;
  const { results } = await db
    .prepare(
      `SELECT l.id, l.created_at, l.tier_interest, l.listing_title, l.company_name,
            l.contact_name, l.contact_email, l.website_url, l.message
     FROM listing_inbox_notices n JOIN listing_leads l ON l.id = n.lead_id
     WHERE n.batch = ? AND n.state = 'pending' ORDER BY l.id DESC`,
    )
    .bind(batch)
    .all<Notice>();
  if (!results.length) return;
  const receipt = await submitResendEmail({
    apiKey,
    to,
    from: getEnvString("RESEND_FROM") || DEFAULT_RESEND_FROM,
    idempotencyKey: `heyclaude/listing-inbox/${batch}`,
    ...inboxMessage(results),
  });
  if (!receipt.accepted || !receipt.messageId) {
    console.warn("[listing-inbox] acceptance unconfirmed");
    return;
  }
  await db
    .prepare(
      `UPDATE listing_inbox_notices SET state = 'accepted', provider_message_id = ?
     WHERE batch = ? AND state = 'pending'`,
    )
    .bind(receipt.messageId, batch)
    .run();
}

export async function recordListingDelivery(event: ResendEvent) {
  const id = event.data?.email_id;
  if (typeof id !== "string" || !id) return;
  const state =
    event.type === "email.delivered"
      ? "delivered"
      : event.type === "email.bounced"
        ? "bounced"
        : event.type === "email.failed"
          ? "failed"
          : null;
  if (!state) return;
  await getSiteDb()
    ?.prepare(
      `UPDATE listing_inbox_notices SET state = ?
     WHERE provider_message_id = ? AND state = 'accepted'`,
    )
    .bind(state, id)
    .run();
}
