/** Hosted MCP analytics. Only project fixed labels and counts from requests and replies.
 * Never send queries, drafts, entry identifiers, error text, raw headers or response bodies.
 * https://posthog.com/docs/mcp-analytics/events
 */
import { hostedTools, packageVersion } from "@heyclaude/mcp/server";
import { PROMPT_DEFINITIONS, resolveToolOperation } from "@heyclaude/mcp/registry";
import { mcpClientFamily } from "@/lib/mcp-usage-lib";

export const POSTHOG_DEFAULT_HOST = "https://us.i.posthog.com";
export const MCP_ANALYTICS_SERVER_NAME = "heyclaude";
/** Most events sent for one request: a JSON-RPC batch beyond it is cut. */
export const MCP_ANALYTICS_EVENT_LIMIT = 10;

const PROTOCOL_VERSION = /^\d{4}-\d{2}-\d{2}$/;
const REJECT_CODE = /^[a-z_]{1,40}$/;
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
    if (typeof info.version === "string" && /^\d{1,4}(?:\.\d{1,4}){1,3}$/.test(info.version))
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
    props.$mcp_client_capabilities = names.sort();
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
  return (key, day) => mcpAnalyticsVisitorId(key, day, id, `conversation:${field}`);
}

function feedbackProperties(args: Row, schema: Row) {
  const properties: Properties = {};
  for (const key of ["feedback_type", "summary", "tool_name", "sentiment"]) {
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
  // The second block is generated by our server. Never read a handle from arbitrary tool input.
  const block = Array.isArray(result.content) && row(result.content[1]).text;
  if (typeof block === "string" && block.length < 100) {
    const handle = row(parse(block)).conversation_id;
    if (
      typeof handle === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(handle)
    ) {
      props.$mcp_conversation_id = handle;
      // Keep discovery and first calls together until the client echoes a handle.
      if (args.conversation_id === handle) {
        props.$session_id = `ses_${handle.replaceAll("-", "")}`;
        props.$mcp_session_source = "conversation";
      }
    }
  }
  return props;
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

function failureType(status: number, reply: Row, result: Row) {
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "permission";
  if (status >= 500) return "api_5xx";
  if (status >= 400) return "validation";
  if (reply.error) return row(reply.error).code === -32603 ? "internal" : "validation";
  // Resource handlers encode their error envelope in a JSON text item.
  const text = Array.isArray(result.contents) && row(result.contents[0]).text;
  const payload =
    typeof text === "string" && text.length <= 4096
      ? row(parse(text))
      : row(result.structuredContent);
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

/** Match replies by typed JSON-RPC ID. Notifications and unmatched successful replies are omitted. */
export function mcpAnalyticsEvents(
  body: string,
  outcome: { status: number; durationMs: number; replies?: McpReplies; userAgent?: string },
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
    const failure = failureType(outcome.status, reply, result);
    const properties: Properties = {
      ...clientProperties(params, method === "initialize"),
      $mcp_request_method: method,
      $mcp_is_error: !!failure,
    };
    // The Workers clock advances only on I/O. A zero is unmeasured and would skew percentiles.
    const elapsed = Math.round(answer?.durationMs ?? outcome.durationMs);
    if (elapsed > 0 && Number.isFinite(elapsed)) properties.$mcp_duration_ms = elapsed;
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
    } else if (method === "resources/read") {
      properties.$mcp_resource_name = resourceName(params.uri);
    } else if (method === "prompts/get") {
      const prompt = PROMPT_DEFINITIONS.find((prompt) => prompt.name === params.name);
      properties.$mcp_resource_name = prompt ? String(prompt.name) : "unknown";
    }
    const session = method === "tools/call" ? clientSession(params, outcome.userAgent) : undefined;
    if (failure) {
      const label = `${properties.$mcp_resource_name ?? method}: ${failure}`;
      properties.$mcp_error_type = failure;
      properties.$mcp_error_message = label;
      if (outcome.status >= 400) properties.$mcp_error_status = outcome.status;
      // Bad inputs remain visible on MCP events without flooding Error Tracking.
      if (failure === "internal" || failure === "api_5xx") {
        exceptions.push({
          event: "$exception",
          clientSession: session,
          properties: {
            ...properties,
            $exception_level: "error",
            $exception_source: event.slice(1).replace("_", "."),
            $exception_fingerprint: `heyclaude:${label}`,
            $exception_list: [
              { type: failure, value: label, mechanism: { type: "generic", handled: true } },
            ],
          },
        });
      }
    }
    events.push({ event, properties, clientSession: session });
  }
  return events.concat(exceptions).slice(0, MCP_ANALYTICS_EVENT_LIMIT);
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
  serverBuild?: string;
};

export type McpAnalyticsRequest = {
  userAgent: string | null;
  vendorClient?: string | null;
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
  const client = analyticsClient(request.userAgent);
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
    $mcp_session_source: "generated",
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
        const properties = { ...shared, ...event.properties };
        if (event.clientSession && config.key) {
          properties.$session_id = await event.clientSession(config.key, timestamp.slice(0, 10));
          properties.$mcp_session_source = "client_metadata";
        }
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
