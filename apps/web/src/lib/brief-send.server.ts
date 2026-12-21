import {
  claimBriefDelivery,
  getBriefDelivery,
  getDueApprovedBriefs,
  getLatestDraft,
  hasBriefPreviewReceipt,
  markBriefSent,
  releaseBriefDeliveryClaim,
  saveBriefDelivery,
  saveBriefPreviewReceipt,
} from "@/lib/brief-issues.server";
import { buildBriefEmail } from "@/lib/brief-email";
import { nextSendSlot } from "@/lib/brief-schedule";
import { signBriefApproveToken } from "@/lib/brief-token.server";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { getSiteDb } from "@/lib/db";
import { loadSponsors, sponsorSnapshots, type SponsorCreative } from "@/lib/sponsor-lib";
import {
  createResendBroadcast,
  getResendBroadcastStatus,
  sendResendBroadcast,
  submitResendEmail,
} from "@/lib/newsletter-send.server";
import { sendDiscordMessage } from "@/lib/notify.server";
import { siteConfig } from "@/lib/site";

// The Weekly Brief steps the Worker's crons run (plugins/newsletter-digest-scheduled.ts): each reads a few D1 rows and
// uses the Worker's Resend and signing secrets, well inside Workers Free's 10 ms of CPU. The Friday draft itself is
// generated in GitHub Actions (lib/scheduled-jobs.server.ts).

const APPROVE_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
/** Includes two six-hour retries and stays within Resend's 24-hour idempotency window. */
export const BRIEF_PREVIEW_WINDOW_MS = 18 * 60 * 60 * 1000;

/**
 * Email the maintainer a signed preview for the latest draft. Keep retries within the provider's idempotency
 * window, including when provider acceptance precedes a database failure.
 */
export async function sendFreshBriefDraftPreview(options: { now?: number } = {}) {
  const now = options.now ?? Date.now();
  const reviewEmail = getEnvString("BRIEF_REVIEW_EMAIL");
  const secret = getEnvString("NEWSLETTER_CONFIRM_SECRET");
  const apiKey = getEnvString("RESEND_API_KEY");
  const from = getEnvString("RESEND_FROM");
  if (!reviewEmail || !secret || !apiKey || !from) return { sent: false };

  const draft = await getLatestDraft();
  const generated = Date.parse(draft?.generated_at ?? "");
  if (!draft || !(generated <= now && generated > now - BRIEF_PREVIEW_WINDOW_MS)) {
    return { sent: false };
  }
  if (await hasBriefPreviewReceipt(draft.number)) return { sent: false };

  const token = await signBriefApproveToken(secret, {
    n: draft.number,
    p: draft.period_through,
    exp: generated + APPROVE_TOKEN_TTL_MS,
  });
  const approveUrl = `${siteConfig.url}/brief/approve?token=${encodeURIComponent(token)}`;
  // Show the sponsors booked for the next send slot, which approval stores with the issue.
  // A failed lookup must not stop the preview (and so the approval link); the
  // preview then shows no block, and approval reads the booking again.
  const db = getSiteDb();
  let sponsors: SponsorCreative[] = [];
  if (db) {
    try {
      sponsors = sponsorSnapshots(await loadSponsors(db, new Date(nextSendSlot(new Date(now)))));
    } catch {
      console.warn("[brief-preview] sponsor lookup failed", { number: draft.number });
    }
  }
  const { subject, html, text } = buildBriefEmail({
    brief: { ...draft.payload, sponsors },
    siteUrl: siteConfig.url,
    dateLabel: draft.period_through,
    approveUrl,
    number: draft.number,
  });
  const receipt = await submitResendEmail({
    apiKey,
    from,
    to: reviewEmail,
    subject,
    html,
    text,
    idempotencyKey: `heyclaude/brief-preview/${draft.number}/${draft.period_through}`,
  });
  if (!receipt.accepted || !receipt.messageId) {
    console.warn("[brief-preview] preview failed", { number: draft.number });
    return { sent: false };
  }
  await saveBriefPreviewReceipt(draft.number, receipt.messageId);
  console.log("[brief-preview] preview accepted", { number: draft.number });
  return { sent: true };
}

/** Request delivery once per approved issue and reconcile its recorded broadcast with Resend. */
export async function sendDueBriefs(options: { now?: Date } = {}) {
  const apiKey = getEnvString("RESEND_API_KEY");
  const segmentId = getEnvString("RESEND_SEGMENT_ID");
  const from = getEnvString("RESEND_FROM");
  if (!apiKey || !segmentId || !from) {
    const missing = [
      !apiKey && "RESEND_API_KEY",
      !segmentId && "RESEND_SEGMENT_ID",
      !from && "RESEND_FROM",
    ].filter(Boolean);
    console.warn(`[brief-send] skipped: missing ${missing.join("/")}`);
    return { sent: 0 };
  }
  let sent = 0;
  const due = await getDueApprovedBriefs((options.now ?? new Date()).toISOString());
  for (const issue of due) {
    let delivery = await getBriefDelivery(issue.number);
    if (!delivery) {
      const { subject, html, text } = buildBriefEmail({
        brief: issue.payload,
        siteUrl: siteConfig.url,
        dateLabel: issue.period_through,
        number: issue.number,
      });
      const draft = await createResendBroadcast({
        apiKey,
        segmentId,
        from,
        subject,
        html,
        text,
        name: `Weekly Brief #${issue.number} — ${issue.period_through}`,
      });
      if (!draft.ok || !draft.id) {
        console.error("[brief-send] could not prepare broadcast", { number: issue.number });
        continue;
      }
      delivery = await saveBriefDelivery(issue.number, draft.id);
      if (!delivery) continue;
    }

    const providerStatus = await getResendBroadcastStatus(apiKey, delivery.broadcast_id);
    if (providerStatus === "sent") {
      if (await markBriefSent(issue.number)) {
        sent += 1;
        const webhook = getEnvString("DISCORD_WEBHOOK_URL");
        if (webhook) await sendDiscordMessage(webhook, `Weekly Brief #${issue.number} sent.`);
        console.log("[brief-send] sent", { number: issue.number });
      }
      continue;
    }
    if (providerStatus === "draft" && !delivery.send_claimed_at) {
      if (!(await claimBriefDelivery(issue.number))) continue;
      const result = await sendResendBroadcast(apiKey, delivery.broadcast_id);
      if (result.rateLimited) {
        await releaseBriefDeliveryClaim(issue.number, delivery.broadcast_id);
        console.warn("[brief-send] rate-limited; will retry", { number: issue.number });
      } else if (!result.ok) {
        console.warn("[brief-send] send needs reconciliation", {
          number: issue.number,
          status: result.status,
        });
      }
    } else if (providerStatus !== "queued" && providerStatus !== "scheduled") {
      console.warn("[brief-send] broadcast needs review", { number: issue.number, providerStatus });
    }
  }
  return { sent };
}
