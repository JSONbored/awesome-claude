import { getDueApprovedBriefs, getLatestDraft, markBriefSent } from "@/lib/brief-issues.server";
import { buildBriefEmail } from "@/lib/brief-email";
import { signBriefApproveToken } from "@/lib/brief-token.server";
import { getEnvString } from "@/lib/cloudflare-env.server";
import {
  recordUmamiEvent,
  sendResendBroadcast,
  sendResendEmail,
} from "@/lib/newsletter-send.server";
import { siteConfig } from "@/lib/site";

// The Weekly Brief steps the Worker's crons run (plugins/newsletter-digest-scheduled.ts): each reads a few D1 rows and
// uses the Worker's Resend and signing secrets, well inside Workers Free's 10 ms of CPU. The Friday draft itself is
// generated in GitHub Actions (lib/scheduled-jobs.server.ts).

const APPROVE_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
/** The Worker's send crons run every 6 h, so a draft younger than this gets exactly one preview email. */
export const BRIEF_PREVIEW_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * Email the maintainer a preview with a signed approve link for a draft generated within the last 6 h, so each draft
 * is previewed once by the 6-hourly cron that follows its generation. Inert unless the review address, signing secret
 * and Resend send credentials exist.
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

  const token = await signBriefApproveToken(secret, {
    n: draft.number,
    p: draft.period_through,
    exp: now + APPROVE_TOKEN_TTL_MS,
  });
  const approveUrl = `${siteConfig.url}/brief/approve?token=${encodeURIComponent(token)}`;
  const { subject, html, text } = buildBriefEmail({
    brief: draft.payload,
    siteUrl: siteConfig.url,
    dateLabel: draft.period_through,
    approveUrl,
  });
  await sendResendEmail({ apiKey, from, to: reviewEmail, subject, html, text });
  console.log("[brief-preview] preview sent", { number: draft.number });
  return { sent: true };
}

/** Send every approved brief whose scheduled send time has arrived to the Resend audience. */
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
    const { subject, html, text } = buildBriefEmail({
      brief: issue.payload,
      siteUrl: siteConfig.url,
      dateLabel: issue.period_through,
    });
    const result = await sendResendBroadcast({
      apiKey,
      segmentId,
      from,
      subject,
      html,
      text,
      name: `Weekly Brief #${issue.number} — ${issue.period_through}`,
    });
    if (result.ok) {
      await markBriefSent(issue.number);
      sent += 1;
      console.log("[brief-send] sent", { number: issue.number });
      await recordUmamiEvent("brief-sent", { number: issue.number });
    } else {
      console.error("[brief-send] send failed", { number: issue.number, status: result.status });
    }
  }
  return { sent };
}
