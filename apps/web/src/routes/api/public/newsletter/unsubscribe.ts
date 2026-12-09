/**
 * POST /api/public/newsletter/unsubscribe
 *
 * Email a confirmation link. The contact is changed only when the recipient
 * confirms the signed request.
 */
import { createApiFileRoute } from "@/lib/api/file-route";

import { newsletterUnsubscribeBodySchema } from "@/lib/api/contracts";
import { apiError, apiJson, createApiHandler, type InferApiBody } from "@/lib/api/router";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { DEFAULT_RESEND_FROM, sendResendEmail } from "@/lib/newsletter-send.server";
import { signConfirmToken } from "@/lib/newsletter-token.server";
import { escapeHtml } from "@/lib/newsletter-emails";
import { siteConfig } from "@/lib/site";

const UNSUBSCRIBE_TTL_MS = 60 * 60 * 1000;

function resolveSegmentIds(segments: string[], generalSegment: string) {
  if (!segments.length) return [generalSegment];
  return [
    ...new Set(
      segments.flatMap((id) => {
        if (id === "all") return [generalSegment];
        const key = `RESEND_SEGMENT_${id.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
        const segment = getEnvString(key);
        return segment ? [segment] : [];
      }),
    ),
  ];
}

export async function removeNewsletterContact(params: {
  email: string;
  segments: string[];
  apiKey: string;
  generalSegment: string;
}) {
  const resolved = resolveSegmentIds(params.segments, params.generalSegment);
  if (!resolved.length) return false;
  for (const id of resolved) {
    try {
      const email = encodeURIComponent(params.email);
      const segment = encodeURIComponent(id);
      const response = await fetch(`https://api.resend.com/contacts/${email}/segments/${segment}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${params.apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok && response.status !== 404) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export const POST = createApiHandler("newsletter.unsubscribe", async ({ body, requestId }) => {
  const payload = body as InferApiBody<typeof newsletterUnsubscribeBodySchema>;

  const apiKey = getEnvString("RESEND_API_KEY");
  const generalSegment = getEnvString("RESEND_SEGMENT_ID");
  const secret = getEnvString("NEWSLETTER_CONFIRM_SECRET");
  if (!apiKey || !generalSegment || !secret) {
    return apiError("newsletter_not_configured", 503, { requestId });
  }
  if (!resolveSegmentIds(payload.segments, generalSegment).length) {
    return apiError("newsletter_segment_not_configured", 400, { requestId });
  }
  const token = await signConfirmToken(secret, {
    ...payload,
    source: "preferences",
    action: "unsubscribe",
    exp: Date.now() + UNSUBSCRIBE_TTL_MS,
  });
  const url = new URL("/api/public/newsletter/confirm", siteConfig.url);
  url.searchParams.set("token", token);
  const sent = await sendResendEmail({
    apiKey,
    from: getEnvString("RESEND_FROM") || DEFAULT_RESEND_FROM,
    to: payload.email,
    subject: "Confirm your HeyClaude unsubscribe request",
    text: `Confirm the change to your HeyClaude email preferences: ${url.href}\n\nYou can ignore this email if you didn't request a change.`,
    html: `<p><a href="${escapeHtml(url.href)}">Confirm the change to your HeyClaude email preferences</a></p><p>You can ignore this email if you didn't request a change.</p>`,
  });
  if (!sent) {
    return apiError("provider_error", 502, { requestId });
  }
  return apiJson({ ok: true, pending: true }, { headers: { "cache-control": "no-store" } });
});

export const Route = createApiFileRoute("/api/public/newsletter/unsubscribe")({
  server: {
    handlers: {
      POST: async ({ request, params }) => POST(request, { params }),
    },
  },
});
