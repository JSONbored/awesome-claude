import { createFileRoute } from "@tanstack/react-router";

import { siteCollectionBody } from "@/lib/umami-collection";
import { apiError } from "@/lib/api/router";
import {
  BodyTooLargeError,
  hasJsonContentType,
  isAllowedOrigin,
  isRateLimited,
  readRequestTextWithinLimit,
} from "@/lib/api-security";
import { logApiWarn } from "@/lib/api-logs";
import {
  campaignReportBody,
  joinAnalyticsUpstreamUrl,
  parseCampaignReportSites,
  scrubSensitiveAnalyticsBody,
} from "@/lib/analytics-proxy";
import { collectWithRelay, mirrorEvent, relayMode } from "@/lib/analytics-relay.server";
import { getCloudflareRuntime, getEnvString } from "@/lib/cloudflare-env.server";
import { analyticsEventSite, isDataCentreNetwork, requestNetwork } from "@/lib/visitor-network-lib";
import { parseAllowedUpstreamOrigins, validateUpstreamOrigin } from "@/lib/upstream-origin-lib";

const BODY_LIMIT_BYTES = 16 * 1024;
const RATE_LIMIT = {
  scope: "umami-collector",
  limit: 60,
  windowMs: 60_000,
} as const;
const DEFAULT_ALLOWED_UPSTREAM_ORIGINS = ["https://tasty.aethereal.dev"] as const;
const DEFAULT_SITE_ID = "b734c138-2949-4527-9160-7fe5d0e81121";

/**
 * True for an event that a crawler sent to the directory's own analytics site
 * from a hosting network. Events for any other site (the daily collection
 * check, which runs from a hosted runner) are left alone.
 */
function isCrawlerVisit(request: Request, body: string): boolean {
  let network = requestNetwork(request);
  if (network.asn === null && !network.organization) {
    network = requestNetwork(getCloudflareRuntime()?.request);
  }
  if (!isDataCentreNetwork(network)) return false;
  return analyticsEventSite(body) === (getEnvString("UMAMI_WEBSITE_ID") || DEFAULT_SITE_ID);
}

/** A bounded, secret-free description of a failed upstream fetch. */
export function upstreamFailureReason(error: unknown): {
  kind: string;
  name: string;
  message: string;
} {
  const name = error instanceof Error ? error.name : typeof error;
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 160);
  const lower = `${name} ${message}`.toLowerCase();
  const kind =
    name === "TimeoutError" || name === "AbortError" || lower.includes("timed out")
      ? "timeout"
      : lower.includes("redirect")
        ? "redirect"
        : lower.includes("dns") || lower.includes("resolve") || lower.includes("not found")
          ? "dns"
          : lower.includes("tls") || lower.includes("ssl") || lower.includes("certificate")
            ? "tls"
            : "network";
  return { kind, name, message };
}

const ADDRESS_PATTERN = /^[0-9a-fA-F:.]{3,45}$/;

/** The visitor's address as Cloudflare reported it, or null when it is not a plain IP. */
export function visitorAddress(request: Request): string | null {
  const candidate = (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    ""
  ).trim();
  return ADDRESS_PATTERN.test(candidate) ? candidate : null;
}

function getRequestId(request: Request) {
  return (
    request.headers.get("cf-ray") || request.headers.get("x-request-id") || crypto.randomUUID()
  );
}

function allowedUpstreamOrigins() {
  return parseAllowedUpstreamOrigins(
    getEnvString("UMAMI_ALLOWED_UPSTREAM_ORIGINS"),
    DEFAULT_ALLOWED_UPSTREAM_ORIGINS,
  );
}

function validatedUpstreamOrigin(upstream: string) {
  return validateUpstreamOrigin(upstream, allowedUpstreamOrigins());
}

/**
 * First-party umami collector proxy. The bundled tracker posts events here; we
 * forward them to the umami instance server-side, preserving the visitor
 * User-Agent and IP (umami needs both for sessions + geolocation). Keeps
 * `connect-src` to `'self'` — no third-party analytics origin in the CSP. Lives
 * under `/u/` (not `/api/`) since it's infra, not a product API.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request);

  if (!isAllowedOrigin(request)) {
    logApiWarn(request, "umami.collector.forbidden_origin");
    return apiError("forbidden_origin", 403, { requestId });
  }

  if (!hasJsonContentType(request)) {
    logApiWarn(request, "umami.collector.invalid_content_type");
    return apiError("invalid_content_type", 415, { requestId });
  }

  if (isRateLimited({ request, ...RATE_LIMIT })) {
    logApiWarn(request, "umami.collector.rate_limited");
    return apiError("rate_limited", 429, { requestId });
  }

  let body: string;
  try {
    body = await readRequestTextWithinLimit(request, BODY_LIMIT_BYTES);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      logApiWarn(request, "umami.collector.payload_too_large");
      return apiError("payload_too_large", 413, { requestId });
    }
    throw error;
  }

  // A browser on a hosting network is a crawler rendering the page, not a
  // visitor. Answer as the collector does for a bot and record nothing.
  if (isCrawlerVisit(request, body)) {
    return new Response('{"beep":"boop"}', {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }

  const mode = relayMode();
  const upstream = validatedUpstreamOrigin(getEnvString("UMAMI_UPSTREAM_URL"));
  if (mode !== "primary" && !upstream)
    return apiError("analytics_not_configured", 404, { requestId });

  const headers = new Headers({
    "content-type": "application/json",
    // umami drops requests without a User-Agent.
    "user-agent": request.headers.get("user-agent") || "Mozilla/5.0 (compatible; HeyClaude)",
  });
  const clientIp = visitorAddress(request);
  if (clientIp) {
    headers.set("x-forwarded-for", clientIp);
    // The analytics host sits behind its platform's own proxy, which reports
    // this Worker's egress address as the caller. Umami reads
    // `cf-connecting-ip` before that, so name the visitor there; without it
    // every visit is located at the Cloudflare data centre that relayed it and
    // visitors sharing a browser version are merged into one.
    headers.set("cf-connecting-ip", clientIp);
  }

  // Umami uses this signed cache token to associate subsequent events with the
  // visit returned by the first request. Forward only a bounded token shape.
  const sessionCache = request.headers.get("x-umami-cache");
  if (sessionCache && sessionCache.length <= 4096 && /^[A-Za-z0-9._-]+$/.test(sessionCache)) {
    headers.set("x-umami-cache", sessionCache);
  }

  const collectorUrl = joinAnalyticsUpstreamUrl(upstream, "/api/send");
  const scrubbedBody = siteCollectionBody(
    scrubSensitiveAnalyticsBody(body),
    getEnvString("UMAMI_WEBSITE_ID") || DEFAULT_SITE_ID,
  );
  if (!scrubbedBody) return new Response(null, { status: 204 });

  // A placement event is also recorded on its campaign's own report site, so
  // one campaign's numbers can be shown without opening the whole site's
  // analytics. Best effort: a failed copy never fails the visitor's request.
  const reportBody = campaignReportBody(
    scrubbedBody,
    parseCampaignReportSites(getEnvString("UMAMI_CAMPAIGN_REPORT_SITES")),
  );
  if (mode === "primary") {
    const main = collectWithRelay(scrubbedBody, headers, true);
    if (reportBody) {
      const copyHeaders = new Headers(headers);
      copyHeaders.delete("x-umami-cache");
      await collectWithRelay(reportBody, copyHeaders, true, true)
        .then((copy) => copy.body?.cancel())
        .catch(() => logApiWarn(request, "umami.collector.campaign_report_failed"));
    }
    return main;
  }
  if (mode === "mirror") {
    await mirrorEvent(scrubbedBody, headers);
    if (reportBody) await mirrorEvent(reportBody, headers, true);
  }
  let report: Promise<unknown> | null = null;
  if (reportBody) {
    const reportHeaders = new Headers(headers);
    // The session token belongs to the main site's session, not the report site's.
    reportHeaders.delete("x-umami-cache");
    report = fetch(collectorUrl, {
      method: "POST",
      redirect: "manual",
      headers: reportHeaders,
      body: reportBody,
      signal: AbortSignal.timeout(8000),
    }).then(
      (copy) => copy.body?.cancel(),
      () => logApiWarn(request, "umami.collector.campaign_report_failed"),
    );
  }

  let response: Response;
  try {
    response = await fetch(collectorUrl, {
      method: "POST",
      // Workers reject the "error" redirect mode unless the
      // fetch_redirect_error compatibility flag is set, so refuse redirects
      // explicitly below instead.
      redirect: "manual",
      headers,
      body: scrubbedBody,
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    // Say why the upstream was unreachable, so a DNS, TLS, redirect or
    // timeout failure is diagnosable from the response alone.
    const reason = upstreamFailureReason(error);
    logApiWarn(request, "umami.collector.upstream_unreachable", reason);
    return apiError("analytics_upstream_unreachable", 502, { requestId, details: reason });
  }

  if (response.status >= 300 && response.status < 400) {
    const reason = {
      kind: "redirect",
      name: "Redirect",
      message: `upstream answered ${response.status}`,
    };
    logApiWarn(request, "umami.collector.upstream_unreachable", reason);
    return apiError("analytics_upstream_unreachable", 502, { requestId, details: reason });
  }

  const text = await response.text();
  if (report) await report;
  return new Response(text, {
    status: response.status,
    headers: {
      "content-type": response.headers.get("content-type") || "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export const Route = createFileRoute("/u/api/send")({
  server: {
    handlers: {
      POST: async ({ request }) => POST(request),
    },
  },
});
