/**
 * PostHog MCP analytics for the hosted MCP endpoint, sent by hand in PostHog's `$mcp_*` event format
 * (https://posthog.com/docs/mcp-analytics/installation/other-languages). Off until POSTHOG_PROJECT_TOKEN is set.
 *
 * What an event carries: the method or the name of one of our tools, how long the request took, whether it failed,
 * the client family (from a fixed list), the protocol version and a visitor ID. It never carries tool arguments, search text, the entry
 * asked for, a response, an IP address or a raw User-Agent. No person profile is created.
 *
 * The visitor ID is a keyed hash of the day, the caller's address and the client family, so it changes every day and
 * cannot be turned back into an address. Without a key it is a random ID per request.
 */
import { mcpClientFamily } from "@/lib/mcp-usage-lib";

export const POSTHOG_DEFAULT_HOST = "https://us.i.posthog.com";
export const MCP_ANALYTICS_SERVER_NAME = "heyclaude";
/** Most events sent for one request: a JSON-RPC batch beyond it is cut. */
export const MCP_ANALYTICS_EVENT_LIMIT = 10;

/** A JSON-RPC error answer is small; a larger body is a result and is not parsed. */
const PROTOCOL_ERROR_MAX_CHARS = 4_000;
const PROTOCOL_VERSION = /^\d{4}-\d{2}-\d{2}$/;
const REJECT_CODE = /^[a-z_]{1,40}$/;

const METHOD_EVENTS: Record<string, string> = {
  initialize: "$mcp_initialize",
  "tools/list": "$mcp_tools_list",
  "tools/call": "$mcp_tool_call",
};

export type McpAnalyticsEvent = {
  event: string;
  properties: Record<string, string | number | boolean>;
};

export type McpAnalyticsOutcome = {
  /** HTTP status of the MCP response. */
  status: number;
  durationMs: number;
  /** The response body, to tell a tool error from a result. Empty when it was not read. */
  responseText?: string;
};

function parseMessages(body: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

function errorType(outcome: McpAnalyticsOutcome, single: boolean): string {
  if (outcome.status !== 200) return `http_${outcome.status}`;
  // In a batch the response does not say which call failed, so no call in it is marked.
  if (!single || !outcome.responseText) return "";
  // Quotes inside a tool's text are escaped in the JSON, so this only matches the result's own field.
  if (/"isError":\s*true/.test(outcome.responseText)) return "tool_error";
  if (outcome.responseText.length > PROTOCOL_ERROR_MAX_CHARS) return "";
  try {
    const answer: unknown = JSON.parse(outcome.responseText);
    const failed =
      answer !== null &&
      typeof answer === "object" &&
      typeof (answer as { error?: unknown }).error === "object" &&
      (answer as { error?: unknown }).error !== null;
    return failed ? "protocol_error" : "";
  } catch {
    return "";
  }
}

/**
 * The events for one MCP request body and its outcome. Pure: no arguments or response content is copied.
 * `toolNames` are the tools the server has; a call to any other name is not reported, so a caller cannot write
 * text of their own into an event.
 */
export function mcpAnalyticsEvents(
  body: string,
  outcome: McpAnalyticsOutcome,
  toolNames: ReadonlySet<string>,
): McpAnalyticsEvent[] {
  const messages = parseMessages(body);
  const single = messages.length === 1;
  const events: McpAnalyticsEvent[] = [];
  for (const message of messages) {
    if (events.length >= MCP_ANALYTICS_EVENT_LIMIT) break;
    if (!message || typeof message !== "object") continue;
    const { method, params } = message as { method?: unknown; params?: unknown };
    const event = typeof method === "string" ? METHOD_EVENTS[method] : undefined;
    if (!event) continue;
    const properties: McpAnalyticsEvent["properties"] = {};
    if (event === "$mcp_tool_call") {
      const name = (params as { name?: unknown } | null | undefined)?.name;
      if (typeof name !== "string" || !toolNames.has(name)) continue;
      const failure = errorType(outcome, single);
      properties.$mcp_tool_name = name;
      properties.$mcp_duration_ms = Math.max(0, Math.round(outcome.durationMs));
      properties.$mcp_is_error = failure !== "";
      if (failure) properties.$mcp_error_type = failure;
    }
    events.push({ event, properties });
  }
  return events;
}

/** The event for a request refused before it reached the server (origin, content type, size, rate limit). */
export function mcpRejectedEvent(code: string, status: number): McpAnalyticsEvent {
  return {
    event: "mcp_request_rejected",
    properties: { reason: REJECT_CODE.test(code) ? code : "other", status },
  };
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A visitor ID that lasts one UTC day: a keyed hash of the day, the address and the client family. */
export async function mcpAnalyticsVisitorId(
  key: string,
  day: string,
  address: string,
  client: string,
): Promise<string> {
  if (!key || !address) return `ses_${crypto.randomUUID().replaceAll("-", "")}`;
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`heyclaude-mcp-analytics:${key}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    hmacKey,
    encoder.encode(`${day}\n${address}\n${client}`),
  );
  return `ses_${hex(digest).slice(0, 32)}`;
}

export type McpAnalyticsConfig = {
  token: string;
  host?: string;
  /** Key for the daily visitor ID. */
  key?: string;
  serverVersion?: string;
};

export type McpAnalyticsRequest = {
  userAgent: string | null;
  address: string;
  protocolVersion: string | null;
  startedAt: Date;
};

/** The body PostHog's /batch/ endpoint takes for these events. */
export async function mcpAnalyticsBatch(
  config: McpAnalyticsConfig,
  request: McpAnalyticsRequest,
  events: McpAnalyticsEvent[],
) {
  const client = mcpClientFamily(request.userAgent);
  const timestamp = request.startedAt.toISOString();
  const visitor = await mcpAnalyticsVisitorId(
    config.key ?? "",
    timestamp.slice(0, 10),
    request.address,
    client,
  );
  const shared: McpAnalyticsEvent["properties"] = {
    distinct_id: visitor,
    $session_id: visitor,
    $process_person_profile: false,
    $geoip_disable: true,
    $mcp_source: "posthog_mcp_analytics",
    $mcp_server_name: MCP_ANALYTICS_SERVER_NAME,
    $mcp_client_name: client,
  };
  if (config.serverVersion) shared.$mcp_server_version = config.serverVersion;
  if (request.protocolVersion && PROTOCOL_VERSION.test(request.protocolVersion))
    shared.$mcp_protocol_version = request.protocolVersion;
  return {
    api_key: config.token,
    batch: events.map((event) => ({
      event: event.event,
      timestamp,
      properties: { ...shared, ...event.properties },
    })),
  };
}

/** Send the events. Never throws: analytics must not fail or slow a request (call it inside waitUntil). */
export async function sendMcpAnalytics(
  config: McpAnalyticsConfig,
  request: McpAnalyticsRequest,
  events: McpAnalyticsEvent[],
  fetcher: typeof fetch = fetch,
): Promise<"sent" | "off" | "empty" | "failed"> {
  if (!config.token) return "off";
  if (!events.length) return "empty";
  try {
    const host = (config.host || POSTHOG_DEFAULT_HOST).replace(/\/+$/, "");
    const response = await fetcher(`${host}/batch/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(await mcpAnalyticsBatch(config, request, events)),
      signal: AbortSignal.timeout(5_000),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
