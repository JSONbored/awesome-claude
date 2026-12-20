// Server-only Resend + umami helpers for newsletter sending. Used by the confirm
// route (welcome email) and the weekly-digest scheduled job (broadcast).

import { collectWithRelay, mirrorEvent, relayMode } from "@/lib/analytics-relay.server";
import { getEnvString } from "@/lib/cloudflare-env.server";

const RESEND_BASE = "https://api.resend.com";
// Resend verifies the mail subdomain for this site.
export const DEFAULT_RESEND_FROM = "HeyClaude <newsletter@mail.heyclau.de>";
const DEFAULT_UMAMI_UPSTREAM = "https://tasty.aethereal.dev";
const DEFAULT_UMAMI_WEBSITE_ID = "b734c138-2949-4527-9160-7fe5d0e81121";

/** Submit a transactional email and read the private Resend receipt. */
export async function submitResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}) {
  try {
    const response = await fetch(`${RESEND_BASE}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
        ...(params.idempotencyKey ? { "Idempotency-Key": params.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: params.from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { accepted: false };
    const receipt = (await response.json().catch(() => undefined)) as { id?: unknown } | undefined;
    return {
      accepted: true,
      messageId: typeof receipt?.id === "string" ? receipt.id : undefined,
    };
  } catch {
    return { accepted: false };
  }
}

/** Send a transactional email via Resend (/emails). Returns provider acceptance. */
export async function sendResendEmail(params: Parameters<typeof submitResendEmail>[0]) {
  return (await submitResendEmail(params)).accepted;
}

type ResendBroadcastResponse = { id?: string; status?: string; name?: string };

async function requestResendBroadcast(
  apiKey: string,
  path: string,
  options: { method: "GET" | "POST"; body?: string },
) {
  try {
    const response = await fetch(`${RESEND_BASE}/broadcasts${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    const body = (await response.json().catch(() => undefined)) as
      (ResendBroadcastResponse & { data?: ResendBroadcastResponse }) | undefined;
    return { ok: response.ok, status: response.status, receipt: body?.data ?? body };
  } catch {
    return { ok: false };
  }
}

/** Prepare a provider draft so the database can retain its ID before sending. */
export async function createResendBroadcast(params: {
  apiKey: string;
  segmentId: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  name: string;
}) {
  const result = await requestResendBroadcast(params.apiKey, "", {
    method: "POST",
    body: JSON.stringify({
      segment_id: params.segmentId,
      from: params.from,
      subject: params.subject,
      html: params.html,
      text: params.text,
      name: params.name,
      send: false,
    }),
  });
  return { ok: result.ok, status: result.status, id: result.receipt?.id };
}

export async function getResendBroadcastStatus(apiKey: string, id: string) {
  const result = await requestResendBroadcast(apiKey, `/${encodeURIComponent(id)}`, {
    method: "GET",
  });
  return result.ok ? result.receipt?.status : undefined;
}

export async function sendResendBroadcast(apiKey: string, id: string) {
  const result = await requestResendBroadcast(apiKey, `/${encodeURIComponent(id)}/send`, {
    method: "POST",
    body: "{}",
  });
  if (result.status === 429 && result.receipt?.name === "rate_limit_exceeded") {
    return { ok: false, status: 429, rateLimited: true };
  }
  return { ok: result.ok, status: result.status };
}

/**
 * Record a server-side umami event (best-effort) so newsletter sends show up in
 * the same dashboard as web traffic. No-op on failure — analytics never blocks.
 */
export async function recordUmamiEvent(
  name: string,
  data?: Record<string, unknown>,
): Promise<void> {
  const upstream = getEnvString("UMAMI_UPSTREAM_URL") || DEFAULT_UMAMI_UPSTREAM;
  const websiteId = getEnvString("UMAMI_WEBSITE_ID") || DEFAULT_UMAMI_WEBSITE_ID;
  try {
    const headers = {
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (compatible; HeyClaude-newsletter)",
    };
    const body = JSON.stringify({
      type: "event",
      payload: {
        website: websiteId,
        hostname: "heyclau.de",
        url: "/__cron/newsletter",
        name,
        data,
      },
    });
    const mode = relayMode();
    if (mode === "primary") {
      const response = await collectWithRelay(body, new Headers(headers), true);
      await response.body?.cancel();
      return;
    }
    if (mode === "mirror") await mirrorEvent(body, new Headers(headers));
    await fetch(`${upstream}/api/send`, {
      method: "POST",
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* best-effort */
  }
}
