const REDACTED_QUERY_VALUE = "[redacted]";

const GENERIC_SENSITIVE_SEARCH_PARAMS = new Set([
  "access_token",
  "auth",
  "code",
  "email",
  "key",
  "secret",
  "signature",
  "state",
  "token",
]);

const SENSITIVE_SEARCH_PARAMS_BY_PATH: Record<string, readonly string[]> = {
  "/brief/approve": ["token"],
};

export function sensitiveSearchParamsForPath(pathname: string) {
  return new Set([
    ...GENERIC_SENSITIVE_SEARCH_PARAMS,
    ...(SENSITIVE_SEARCH_PARAMS_BY_PATH[pathname] ?? []),
  ]);
}

export function joinAnalyticsUpstreamUrl(upstream: string, path: string) {
  const base = upstream.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}

export function scrubSensitiveUrlSearch(rawUrl: unknown): unknown {
  if (typeof rawUrl !== "string") return rawUrl;

  let url: URL;
  try {
    url = new URL(rawUrl, "https://heyclau.de");
  } catch {
    return rawUrl;
  }

  const sensitiveParams = sensitiveSearchParamsForPath(url.pathname);
  let changed = false;
  for (const param of [...url.searchParams.keys()]) {
    if (sensitiveParams.has(param.toLowerCase())) {
      url.searchParams.set(param, REDACTED_QUERY_VALUE);
      changed = true;
    }
  }
  if (!changed) return rawUrl;

  return rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
    ? url.toString()
    : `${url.pathname}${url.search}${url.hash}`;
}

export function scrubSensitiveAnalyticsBody(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return body;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return body;
  const event = parsed as { payload?: { url?: unknown; referrer?: unknown } };
  if (!event.payload || typeof event.payload !== "object" || Array.isArray(event.payload)) {
    return body;
  }

  const { url, referrer } = event.payload;
  const scrubbedUrl = scrubSensitiveUrlSearch(url);
  const scrubbedReferrer = scrubSensitiveUrlSearch(referrer);
  if (scrubbedUrl === url && scrubbedReferrer === referrer) return body;

  event.payload.url = scrubbedUrl;
  event.payload.referrer = scrubbedReferrer;
  return JSON.stringify(event);
}

const CAMPAIGN_EVENTS: Record<string, "view" | "click"> = {
  sponsorship_impression: "view",
  sponsorship_outbound_click: "click",
};
const CAMPAIGN_PLACEMENTS = new Set(["footer", "page", "listing", "brief", "entry"]);
const CAMPAIGN_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const REPORT_SITE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_REPORT_SITES = 50;

/**
 * Parse the server-side `{ "<campaign>": "<analytics site id>" }` setting.
 * Malformed input and malformed entries are dropped, never trusted.
 */
export function parseCampaignReportSites(raw: string | undefined): Map<string, string> {
  const sites = new Map<string, string>();
  if (!raw) return sites;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return sites;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return sites;
  for (const [campaign, site] of Object.entries(parsed)) {
    if (sites.size >= MAX_REPORT_SITES) break;
    if (
      typeof site === "string" &&
      CAMPAIGN_KEY_PATTERN.test(campaign) &&
      REPORT_SITE_PATTERN.test(site)
    ) {
      sites.set(campaign, site);
    }
  }
  return sites;
}

/**
 * The copy of a placement event for its campaign's own report site, or null
 * when the event is not a placement event or the campaign has no report site.
 * A view is recorded as a pageview of the page the placement was seen on and a
 * click as a `click` event; both carry the placement as their tag. The site id
 * comes from server configuration only, never from the browser.
 */
export function campaignReportBody(
  body: string,
  sites: ReadonlyMap<string, string>,
): string | null {
  if (sites.size === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const { type, payload } = parsed as { type?: unknown; payload?: unknown };
  if (type !== "event" || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const source = payload as Record<string, unknown>;
  const kind = typeof source.name === "string" ? CAMPAIGN_EVENTS[source.name] : undefined;
  const data = source.data;
  if (!kind || !data || typeof data !== "object" || Array.isArray(data)) return null;
  const { campaign, placement } = data as { campaign?: unknown; placement?: unknown };
  const site = typeof campaign === "string" ? sites.get(campaign) : undefined;
  if (!site) return null;

  const report: Record<string, unknown> = { website: site };
  for (const field of ["hostname", "url", "referrer", "title", "screen", "language"]) {
    if (typeof source[field] === "string") report[field] = source[field];
  }
  if (typeof placement === "string" && CAMPAIGN_PLACEMENTS.has(placement)) {
    report.tag = placement;
    if (kind === "click") report.data = { placement };
  }
  if (kind === "click") report.name = "click";
  return JSON.stringify({ type: "event", payload: report });
}
