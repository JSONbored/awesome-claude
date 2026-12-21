/** Hosted MCP analytics. Only project fixed labels and counts from requests and replies.
 * Never send queries, drafts, entry identifiers, error text, raw headers or response bodies.
 * https://posthog.com/docs/mcp-analytics/events
 */
import {
  hostedTools,
  packageVersion,
  PROMPT_DEFINITIONS,
  resolveToolOperation,
} from "@heyclaude/mcp/registry";
import { mcpClientFamily } from "@/lib/mcp-usage-lib";

export const POSTHOG_DEFAULT_HOST = "https://us.i.posthog.com";
export const MCP_ANALYTICS_SERVER_NAME = "heyclaude";
/** Maximum calls per request, each with at most one linked exception. */
export const MCP_ANALYTICS_EVENT_LIMIT = 10;

const PROTOCOL_VERSION = /^\d{4}-\d{2}-\d{2}$/;
const REJECT_CODES = new Set([
  "forbidden_origin",
  "invalid_content_type",
  "payload_too_large",
  "rate_limited",
  "transport",
  "internal_error",
]);
const METHODS = new Map([
  ["initialize", "$mcp_initialize"],
  ["tools/list", "$mcp_tools_list"],
  ["tools/call", "$mcp_tool_call"],
  ["resources/list", "$mcp_resources_list"],
  ["resources/templates/list", "$mcp_resources_list"],
  ["resources/read", "$mcp_resource_read"],
  ["prompts/list", "$mcp_prompts_list"],
  ["prompts/get", "$mcp_prompt_get"],
]);

type Row = Record<string, unknown>;
type Properties = Record<string, string | number | boolean | string[] | Row | Row[]>;
export type McpAnalyticsEvent = {
  event: string;
  properties: Properties;
  // Only the daily digest goes on the wire, never the client's identifier.
  clientSession?: (key: string, day: string) => Promise<string>;
  conversation?: (key: string, day: string) => Promise<string>;
};
export type McpReplies = Map<string | number, { message: unknown; durationMs: number }>;

function row(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// PostHog derives harnesses from the vendor, client name and product/surface.
// Preserve those distinctions without copying arbitrary header or clientInfo text.
function analyticsClient(value: string | null) {
  const agent = value?.toLowerCase() ?? "";
  if (/^openai-mcp\//.test(agent)) {
    const surface = agent.match(/\(\s*(chatgpt|agent builder|responses api|codex)[,;)]/)?.[1];
    return surface ? `openai-mcp ${surface}` : "openai-mcp";
  }
  if (/^(claude-user|anthropic\/claudeai|claude-ai)(?:\/|$)/.test(agent)) return "claude-ai";
  if (/^(gemini-cli|opencode|kiro|grok|antigravity|replit|devin)(?:\/|$)/.test(agent))
    return agent.split("/")[0];
  const family = mcpClientFamily(value);
  return family === "vscode" ? "Visual Studio Code" : family;
}

function clientProperties(params: Row, handshake: boolean): Properties {
  const meta = row(params._meta);
  const info = row(
    meta["io.modelcontextprotocol/clientInfo"] ?? (handshake ? params.clientInfo : null),
  );
  const protocol =
    meta["io.modelcontextprotocol/protocolVersion"] ?? (handshake ? params.protocolVersion : null);
  const props: Properties = {};
  if (typeof protocol === "string" && PROTOCOL_VERSION.test(protocol))
    props.$mcp_protocol_version = protocol;
  if (typeof info.name === "string") {
    const client = analyticsClient(info.name);
    if (client !== "other" && client !== "none") props.$mcp_client_name = client;
    if (
      props.$mcp_client_name &&
      typeof info.version === "string" &&
      /^\d{1,4}(?:\.\d{1,4}){1,2}$/.test(info.version)
    )
      props.$mcp_client_version = info.version;
  }
  const caps =
    meta["io.modelcontextprotocol/clientCapabilities"] ?? (handshake ? params.capabilities : null);
  if (caps && typeof caps === "object" && !Array.isArray(caps)) {
    const names: string[] = [];
    for (const name of ["elicitation", "experimental", "roots", "sampling", "tasks"]) {
      const value = row(caps)[name];
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      names.push(name);
      for (const key of ["form", "url", "tools", "context", "list", "cancel", "requests"]) {
        const child = row(value)[key];
        if (child && typeof child === "object" && !Array.isArray(child))
          names.push(`${name}.${key}`);
      }
      if (name === "elicitation" && Object.keys(value).length === 0) names.push("elicitation.form");
    }
    props.$mcp_client_capabilities = names.sort().slice(0, 32);
  }
  return props;
}

function modelId(value: unknown) {
  return typeof value === "string" &&
    /^(?:gpt-\d(?:\.\d)?(?:-(?:mini|nano|codex|pro))?|o[134](?:-mini)?|claude-(?:sonnet|haiku|opus)-\d(?:-\d)?|gemini-\d(?:\.\d)?-(?:pro|flash))(?:-\d{8})?$/.test(
      value,
    )
    ? value
    : undefined;
}

// Recognize the client before interpreting a generic metadata field like sessionId.
// These labels follow @posthog/mcp's client-conversation table.
function clientSession(params: Row, userAgent = ""): McpAnalyticsEvent["clientSession"] {
  const meta = row(params._meta);
  const name = row(meta["io.modelcontextprotocol/clientInfo"]).name;
  const client = typeof name === "string" ? name.toLowerCase() : "";
  let field: string;
  if (/^openai-mcp\//i.test(userAgent)) field = "openai/session";
  else if (/^codex-mcp-client\//i.test(userAgent) || client === "codex-mcp-client")
    field = "sessionId";
  else if (
    /^visual studio code( - insiders)?\//i.test(userAgent) ||
    /^visual studio code( - insiders)?$/.test(client)
  )
    field = "vscode.conversationId";
  else if (
    /^(claude-user$|claude-code\/)/i.test(userAgent) ||
    ["anthropic/claudeai", "claude-code"].includes(client)
  )
    field = "com.anthropic/session";
  else if (/^cursor\//i.test(userAgent) || ["cursor", "cursor-vscode"].includes(client))
    field = "gen_ai.conversation.id";
  else return;
  const value = meta[field];
  if (typeof value !== "string" || !/^[\x20-\x7e]{1,128}$/.test(value)) return;
  let id = value;
  if (field === "sessionId" || field === "vscode.conversationId") {
    if (
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ||
      value === "00000000-0000-0000-0000-000000000000"
    )
      return;
    id = value.toLowerCase();
  }
  return (key, day) => mcpSessionDigest(key, day, id, `conversation:${field}`);
}

function feedbackProperties(args: Row, schema: Row) {
  const properties: Properties = {};
  for (const key of [
    "feedback_type",
    "summary",
    "tool_name",
    "sentiment",
    "details",
    "friction_points",
    "suggested_improvement",
  ]) {
    const choices = row(schema[key]).enum;
    const value = args[key];
    if (typeof value !== "string" || !Array.isArray(choices) || !choices.includes(value)) continue;
    const suffix = key === "feedback_type" ? "type" : key === "tool_name" ? "tool" : key;
    properties[`$mcp_feedback_${suffix}`] = value;
  }
  if (typeof args.task_completed === "boolean")
    properties.$mcp_feedback_task_completed = args.task_completed;
  if (properties.$mcp_feedback_summary) {
    properties.$mcp_intent = properties.$mcp_feedback_summary;
    properties.$mcp_intent_source = "context_parameter";
  }
  return properties;
}

function toolProperties(params: Row, result: Row, failed: boolean): Properties | null {
  const tool = hostedTools.find(({ name }) => name === params.name);
  if (!tool || result.resultType === "task") return null;
  const args = row(params.arguments);
  const schema = row(tool.inputSchema.properties);
  const context = row(schema.context).enum;
  const explicit =
    typeof args.context === "string" && Array.isArray(context) && context.includes(args.context);
  const keys = Object.keys(args).filter(
    (key) => !["context", "llm_model", "conversation_id"].includes(key),
  );
  const known = keys.filter((key) => key.length <= 64 && Object.hasOwn(schema, key)).sort();
  if (keys.length > known.length) known.push("[redacted]");
  const props: Properties = {
    $mcp_tool_name: tool.name,
    $mcp_resource_name: tool.name,
    $mcp_tool_description: tool.description,
    $mcp_input_keys: known.slice(0, 20),
  };
  if (tool.name === "send_feedback") {
    if (!failed) Object.assign(props, feedbackProperties(args, schema));
  } else if (tool.name !== "get_more_tools") {
    // Build the SDK envelopes from the schema. Every value and text block stays redacted,
    // including the duplicate JSON in content. Only a result count and booleans survive.
    const redacted = Object.fromEntries(known.slice(0, 20).map((key) => [key, "[redacted]"]));
    props.$mcp_parameters = {
      request: { method: "tools/call", params: { name: tool.name, arguments: redacted } },
    };
    const payload = row(result.structuredContent);
    if (typeof payload.ok === "boolean") {
      props.$mcp_response = {
        isError: result.isError === true,
        content: [{ type: "text", text: "[redacted]" }],
        structuredContent: { ok: payload.ok },
      };
      if (Array.isArray(payload.entries)) props.mcp_result_count = payload.entries.length;
    }
    const route = failed ? { operation: tool.name } : resolveToolOperation(tool.name, args);
    const operation = "operation" in route ? route.operation : tool.name;
    props.$mcp_tool_category = operation.split(".")[0];
    props.$mcp_intent = operation;
    props.$mcp_intent_source = "inferred";
  }
  if (explicit) {
    props.$mcp_intent = String(args.context);
    props.$mcp_intent_source = "context_parameter";
  }
  const metadataModel = modelId(row(row(params._meta)["x-codex-turn-metadata"]).model);
  const model = metadataModel ?? modelId(args.llm_model);
  if (model) {
    props.$mcp_llm_model = model;
    props.$mcp_llm_model_source = metadataModel ? "client_metadata" : "self_reported";
  }
  return props;
}

// Even a valid UUID can be supplied by a caller. Only serialize a keyed digest.
function conversation(result: Row): McpAnalyticsEvent["conversation"] {
  const block = Array.isArray(result.content) && row(result.content[1]).text;
  if (typeof block !== "string" || block.length >= 100) return;
  const handle = row(parse(block)).conversation_id;
  if (
    typeof handle === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(handle)
  ) {
    return (key, day) => mcpSessionDigest(key, day, handle, "conversation:hosted");
  }
}

function resourceName(uri: unknown) {
  if (typeof uri !== "string") return "unknown";
  const path = uri.split(/[?#]/, 1)[0];
  if (/^heyclaude:\/\/entry\/[^/]+\/[^/]+$/.test(path))
    return "heyclaude://entry/{category}/{slug}";
  if (/^heyclaude:\/\/category\/[^/]+$/.test(path)) return "heyclaude://category/{category}";
  return [
    "heyclaude://feeds/directory",
    "heyclaude://registry/trending",
    "heyclaude://registry/recent",
    "heyclaude://jobs/active",
  ].includes(path)
    ? path
    : "unknown";
}

function timing(replyMs: number | undefined, requestMs: number): Properties {
  const hasReply = replyMs !== undefined && Number.isFinite(replyMs) && replyMs >= 0;
  const ms = hasReply ? replyMs : requestMs;
  if (!Number.isFinite(ms) || ms < 0) return { mcp_timing_quality: "unavailable" };
  // Workers can return the same timestamp until the next I/O boundary.
  return {
    $mcp_duration_ms: ms,
    mcp_timing_source: hasReply ? "handler" : "http",
    mcp_timing_quality: ms === 0 ? "zero_clock_delta" : ms < 1 ? "sub_millisecond" : "measured",
  };
}

function failureType(status: number, reply: Row, result: Row, cause?: unknown) {
  if (cause instanceof Error && cause.name === "TimeoutError") return "timeout";
  if (cause instanceof Error && cause.name === "AbortError") return "cancelled";
  if (status === 408 || status === 504) return "timeout";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "permission";
  if (status === 404) return "missing_context";
  if (status >= 500) return "api_5xx";
  if (status >= 400) return cause ? "api_4xx" : "validation";
  if (reply.error) {
    switch (row(reply.error).code) {
      case -32001:
        return "timeout";
      case -32042:
        return "input_required";
      case -32000:
      case -32800:
        return "cancelled";
      case -32002:
        return "missing_context";
      case -32700:
      case -32600:
      case -32601:
      case -32602:
        return "validation";
      default:
        return "internal";
    }
  }
  // Resource handlers encode their error envelope in a JSON text item.
  const text = Array.isArray(result.contents) && row(result.contents[0]).text;
  const payload =
    typeof text === "string" && text.length <= 4096
      ? row(parse(text))
      : row(result.structuredContent ?? result);
  if (result.isError !== true && payload.ok !== false) return "";
  switch (row(payload.error).code) {
    case "invalid_request":
      return "validation";
    case "not_found":
      return "missing_context";
    case "unavailable":
      return "api_5xx";
    default:
      return "internal";
  }
}

// Keep only known bundle/source basenames and numeric code locations.
function exceptionList(cause: unknown, failure: string, label: string) {
  const list: Row[] = [];
  do {
    const item: Row = {
      type: failure,
      value: label,
      mechanism: { type: "generic", handled: true },
    };
    if (cause instanceof Error) {
      if (
        ["TypeError", "SyntaxError", "RangeError", "TimeoutError", "AbortError"].includes(
          cause.name,
        )
      )
        item.type = cause.name;
      const frames: Row[] = [];
      for (const line of cause.stack?.split("\n", 16) ?? []) {
        if (!/^\s+at /.test(line)) continue;
        const match = line.match(
          /[ (\/](worker\.js|index\.mjs|mcp\.ts|server-lib\.js|registry-(?:fetch|tool-orchestration)-lib\.js|mcp-artifact-readers-lib\.ts):(\d{1,7}):(\d{1,7})\)?$/,
        );
        if (match)
          frames.push({
            filename: match[1],
            lineno: Number(match[2]),
            colno: Number(match[3]),
            in_app: true,
          });
        if (frames.length === 8) break;
      }
      if (frames.length) item.stacktrace = { type: "raw", frames: frames.reverse() };
    }
    list.push(item);
    cause = cause instanceof Error ? cause.cause : undefined;
  } while (cause instanceof Error && list.length < 3);
  return list;
}

function recordFailure(
  call: McpAnalyticsEvent,
  failure: string,
  status: number,
  cause?: unknown,
): McpAnalyticsEvent | undefined {
  const { properties } = call;
  const name = properties.$mcp_resource_name ?? properties.$mcp_request_method ?? "transport";
  const label = String(name) + ": " + failure;
  properties.$mcp_error_type = failure;
  properties.$mcp_error_message = label;
  if (status >= 400) properties.$mcp_error_status = status;
  if (!["internal", "api_5xx", "timeout"].includes(failure)) {
    properties.mcp_warning = failure;
    return;
  }
  const context: Properties = {};
  for (const key of [
    "$mcp_tool_name",
    "$mcp_resource_name",
    "$mcp_request_method",
    "$mcp_client_name",
    "$mcp_client_version",
    "$mcp_protocol_version",
    "$mcp_error_type",
    "$mcp_error_status",
  ]) {
    if (key in properties) context[key] = properties[key];
  }
  return {
    event: "$exception",
    clientSession: call.clientSession,
    conversation: call.conversation,
    properties: {
      ...context,
      $exception_level: "error",
      $exception_source: call.event.startsWith("$")
        ? call.event.slice(1).replace("_", ".")
        : "mcp.transport",
      $exception_fingerprint: "heyclaude:" + label,
      $exception_list: exceptionList(cause, failure, label),
    },
  };
}

/** Match replies by typed JSON-RPC ID. Notifications and unmatched successful replies are omitted. */
export function mcpAnalyticsEvents(
  body: string,
  outcome: {
    status: number;
    durationMs: number;
    replies?: McpReplies;
    userAgent?: string;
    failures?: Map<string | number, unknown>;
    cause?: unknown;
  },
): McpAnalyticsEvent[] {
  const parsed = parse(body);
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  const events: McpAnalyticsEvent[] = [];
  const exceptions: McpAnalyticsEvent[] = [];
  for (const message of messages) {
    if (events.length >= MCP_ANALYTICS_EVENT_LIMIT) break;
    const { method, id } = row(message);
    if (typeof method !== "string" || (typeof id !== "number" && typeof id !== "string")) continue;
    let event = METHODS.get(method);
    if (!event) continue;
    const answer = outcome.replies?.get(id);
    if (!answer && outcome.status < 400) continue;
    const params = row(row(message).params);
    const reply = row(answer?.message);
    const result = row(reply.result);
    const cause = outcome.cause ?? outcome.failures?.get(id);
    const upstream = row(cause).status;
    const status =
      typeof upstream === "number" &&
      Number.isInteger(upstream) &&
      upstream >= 400 &&
      upstream <= 599
        ? upstream
        : outcome.status;
    const failure =
      failureType(status, reply, result, cause) ||
      (method === "prompts/get" && !PROMPT_DEFINITIONS.some((prompt) => prompt.name === params.name)
        ? "missing_context"
        : "");
    const properties: Properties = {
      ...clientProperties(params, method === "initialize"),
      $mcp_request_method: method,
      $mcp_is_error: !!failure,
    };
    Object.assign(properties, timing(answer?.durationMs, outcome.durationMs));
    if (method === "tools/call") {
      const tool = toolProperties(params, result, !!failure);
      if (!tool) {
        if (!failure || typeof params.name !== "string" || !params.name.trim()) continue;
        event = "$mcp_unknown_tool";
        properties.$mcp_tool_name = "[redacted]";
        properties.$mcp_resource_name = "[redacted]";
      } else {
        Object.assign(properties, tool);
        if (!failure && params.name === "get_more_tools") event = "$mcp_missing_capability";
        if (!failure && params.name === "send_feedback") event = "$mcp_feedback";
        const structured = row(result.structuredContent);
        const round = result.resultType === "input_required" ? result : structured;
        if (!failure && round.resultType === "input_required") {
          event = "$mcp_input_required";
          const methods = Object.values(row(round.inputRequests)).map(
            (request) => row(request).method,
          );
          properties.$mcp_input_request_methods = [
            "elicitation/create",
            "sampling/createMessage",
            "roots/list",
          ].filter((method) => methods.includes(method));
          delete properties.$mcp_resource_name;
        }
      }
    } else if (method === "tools/list" && Array.isArray(result.tools)) {
      const listed = result.tools.map((tool) => row(tool).name);
      const names = hostedTools.map((tool) => tool.name).filter((name) => listed.includes(name));
      properties.$mcp_listed_tool_names = names;
      properties.$mcp_tools_count = names.length;
      properties.$mcp_response = { tools: names.map((name) => ({ name })) };
    } else if (method === "resources/list" || method === "resources/templates/list") {
      const templates = method === "resources/templates/list";
      const field = templates ? "resourceTemplates" : "resources";
      const key = templates ? "uriTemplate" : "uri";
      const listed = result[field];
      if (Array.isArray(listed)) {
        properties.$mcp_response = {
          [field]: listed.slice(0, 64).map((item) => ({ [key]: resourceName(row(item)[key]) })),
        };
        properties.mcp_result_count = listed.length;
      }
    } else if (method === "prompts/list" && Array.isArray(result.prompts)) {
      const listed = result.prompts.map((item) => row(item).name);
      properties.$mcp_response = {
        prompts: PROMPT_DEFINITIONS.filter(({ name }) => listed.includes(name)).map(({ name }) => ({
          name,
        })),
      };
    } else if (method === "resources/read") {
      properties.$mcp_resource_name = resourceName(params.uri);
    } else if (method === "prompts/get") {
      const prompt = PROMPT_DEFINITIONS.find((prompt) => prompt.name === params.name);
      properties.$mcp_resource_name = prompt ? String(prompt.name) : "unknown";
    }
    const call: McpAnalyticsEvent = {
      event,
      properties,
      clientSession: clientSession(params, outcome.userAgent),
      conversation: method === "tools/call" ? conversation(result) : undefined,
    };
    if (failure) {
      const exception = recordFailure(call, failure, status, cause);
      if (exception) exceptions.push(exception);
    }
    events.push(call);
  }
  if (!events.length && outcome.status >= 400) {
    const rejected = mcpRejectedEvent(
      outcome.status >= 500 ? "internal_error" : "transport",
      outcome.status,
    );
    Object.assign(rejected.properties, timing(undefined, outcome.durationMs));
    events.push(rejected);
    const exception = recordFailure(
      rejected,
      failureType(outcome.status, {}, {}, outcome.cause),
      outcome.status,
      outcome.cause,
    );
    if (exception) exceptions.push(exception);
  }
  return events.concat(exceptions);
}

/** The event for a request refused before it reached the server (origin, content type, size, rate limit). */
export function mcpRejectedEvent(code: string, status: number): McpAnalyticsEvent {
  return {
    event: "mcp_request_rejected",
    properties: {
      reason: REJECT_CODES.has(code) ? code : "other",
      status,
      $mcp_is_error: true,
      ...(status < 500 ? { mcp_warning: failureType(status, {}, {}) } : {}),
    },
  };
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Domain-separated daily conversation digest. */
export async function mcpSessionDigest(
  key: string,
  day: string,
  identifier: string,
  source: string,
): Promise<string> {
  if (!key || !identifier) return `ses_${crypto.randomUUID().replaceAll("-", "")}`;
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
    encoder.encode(`${day}\n${identifier}\n${source}`),
  );
  return `ses_${hex(digest).slice(0, 32)}`;
}

export type McpAnalyticsConfig = {
  token: string;
  host?: string;
  /** Key for daily conversation digests. */
  key?: string;
  serverVersion?: string;
  serverBuild?: string;
};

export type McpAnalyticsRequest = {
  userAgent: string | null;
  vendorClient?: string | null;
  protocolVersion: string | null;
  startedAt: Date;
};

/** The body PostHog's /batch/ endpoint takes for these events. */
export async function mcpAnalyticsBatch(
  config: McpAnalyticsConfig,
  request: McpAnalyticsRequest,
  events: McpAnalyticsEvent[],
) {
  const client = analyticsClient(request.userAgent);
  const timestamp = request.startedAt.toISOString();
  const generated = "ses_" + crypto.randomUUID().replaceAll("-", "");
  const shared: McpAnalyticsEvent["properties"] = {
    $process_person_profile: false,
    $geoip_disable: true,
    $mcp_interface: "mcp",
    $mcp_source: "posthog_mcp_analytics",
    $mcp_server_name: MCP_ANALYTICS_SERVER_NAME,
    $mcp_client_name: client,
  };
  shared.$mcp_server_version = config.serverVersion ?? packageVersion;
  if (config.serverBuild) shared.$mcp_server_build = config.serverBuild;
  const surface = request.userAgent
    ?.toLowerCase()
    .match(/^claude-code\/[^ (]+\s*\((claude-desktop|claude-vscode|sdk|cli)(?:[-, )]|$)/)?.[1];
  if (surface) shared.$mcp_client_user_agent = `claude-code/ (${surface})`;
  else if (client !== "other" && client !== "none") shared.$mcp_client_user_agent = client;
  const vendor = request.vendorClient?.toLowerCase();
  if (vendor && /^(?:claude-?(?:code|ai|design|artifacts)|cowork)$/.test(vendor))
    shared.$mcp_vendor_client = vendor;
  if (request.protocolVersion && PROTOCOL_VERSION.test(request.protocolVersion))
    shared.$mcp_protocol_version = request.protocolVersion;
  return {
    api_key: config.token,
    batch: await Promise.all(
      events.map(async (event) => {
        const day = timestamp.slice(0, 10);
        const native = config.key && (await event.clientSession?.(config.key, day));
        const handle = config.key && (await event.conversation?.(config.key, day));
        const session = native || handle || generated;
        const properties = {
          ...shared,
          ...event.properties,
          $ip: null,
          distinct_id: session,
          $session_id: session,
          $mcp_session_source: native ? "client_metadata" : handle ? "conversation" : "generated",
          ...(handle ? { $mcp_conversation_id: handle.slice(4) } : {}),
        };
        return { event: event.event, timestamp, properties };
      }),
    ),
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
    return await postBatch(config, await mcpAnalyticsBatch(config, request, events), fetcher);
  } catch {
    return "failed";
  }
}

// Synthetic round trips have no MCP source, session, caller or native usage event.
export async function sendMcpProbe(
  config: McpAnalyticsConfig,
  probe: { ok: boolean; latencyMs: number },
  fetcher: typeof fetch = fetch,
) {
  if (!config.token) return "off";
  return postBatch(
    config,
    {
      api_key: config.token,
      batch: [
        {
          event: "heyclaude_mcp_probe",
          properties: {
            distinct_id: "heyclaude-status-probe",
            $ip: null,
            $geoip_disable: true,
            $process_person_profile: false,
            synthetic: true,
            tool: "about",
            success: probe.ok,
            round_trip_ms: probe.latencyMs,
          },
        },
      ],
    },
    fetcher,
  );
}

async function postBatch(
  config: McpAnalyticsConfig,
  body: unknown,
  fetcher: typeof fetch,
): Promise<"sent" | "failed"> {
  try {
    const host = (config.host || POSTHOG_DEFAULT_HOST).replace(/\/+$/, "");
    const response = await fetcher(`${host}/batch/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "0.0.0.0",
        "x-forwarded-for": "0.0.0.0",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
