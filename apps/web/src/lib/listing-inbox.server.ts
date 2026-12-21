import { safeEmailSchema } from "@/lib/api/listing-lead-schema";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { getSiteDb } from "@/lib/db";
import { escapeHtml } from "@/lib/newsletter-emails-lib";
import { DEFAULT_RESEND_FROM } from "@/lib/newsletter-send.server";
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

function inboxMessage(row: Notice) {
  const company = row.company_name
    .replace(/[^\p{L}\p{M}\p{N} .&'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  const subject = [`HeyClaude listing inquiry #${row.id}`, company].filter(Boolean).join(" — ");
  const text = [
    "Website inquiry. Check the unverified reply address before sending.",
    `#${row.id} · ${row.created_at} UTC · ${row.tier_interest}`,
    row.listing_title,
    row.company_name,
    `${row.contact_name} <${row.contact_email}>`,
    row.website_url,
    row.message && "\n" + row.message,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    subject,
    text,
    reply_to: safeEmailSchema.parse(row.contact_email),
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
  // The provider returns one ID per message in request order. Keep the
  // recipient fixed and the reply address specific to each inquiry.
  const from = getEnvString("RESEND_FROM") || DEFAULT_RESEND_FROM;
  const response = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `heyclaude/listing-inbox/${batch}`,
    },
    body: JSON.stringify(results.map((row) => ({ from, to, ...inboxMessage(row) }))),
    signal: AbortSignal.timeout(8000),
  });
  const data = response.ok
    ? ((await response.json()) as { data?: { id?: string }[] }).data
    : undefined;
  if (
    !Array.isArray(data) ||
    data.length !== results.length ||
    data.some((item) => typeof item?.id !== "string" || !item.id) ||
    new Set(data.map((item) => item.id)).size !== results.length
  ) {
    console.warn("[listing-inbox] acceptance unconfirmed");
    return;
  }
  const ids = Object.fromEntries(results.map((row, i) => [row.id, data[i].id]));
  await db
    .prepare(
      `UPDATE listing_inbox_notices SET state = 'accepted',
       provider_message_id = json_extract(?, '$."' || lead_id || '"')
     WHERE batch = ? AND state = 'pending'`,
    )
    .bind(JSON.stringify(ids), batch)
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
