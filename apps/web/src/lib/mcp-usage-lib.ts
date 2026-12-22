/**
 * Daily usage counts for the hosted MCP endpoint.
 *
 * One row per day, JSON-RPC method, tool and client family, with a call
 * count. Nothing about the caller or the arguments is kept: no IP address,
 * session, query text or entry asked for. A request body is read only for its
 * method names and, for tools/call and prompts/get, the tool or prompt name.
 */
import { PROMPT_DEFINITIONS, TOOL_DEFINITIONS } from "@heyclaude/mcp/registry";
import type { D1DatabaseLike } from "@/lib/db";

/** The methods counted. Pings and notifications say nothing about use. */
export const MCP_USAGE_METHODS = [
  "initialize",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/templates/list",
  "resources/read",
  "prompts/list",
  "prompts/get",
] as const;

/** Most messages counted from one request body; a batch beyond it is cut. */
export const MCP_USAGE_BATCH_LIMIT = 20;

const METHODS = new Set<string>(MCP_USAGE_METHODS);
const NAMED_METHODS = new Set(["tools/call", "prompts/get"]);
const TOOLS = new Set<string>(TOOL_DEFINITIONS.map(({ name }) => name));
const PROMPTS = new Set<string>(PROMPT_DEFINITIONS.map(({ name }) => String(name)));

const CLIENT_FAMILIES: [string, RegExp][] = [
  ["heyclaude-mcp", /heyclaude/i],
  ["claude-code", /claude-code|claude-cli/i],
  ["claude", /claude|anthropic/i],
  ["codex", /codex|openai/i],
  ["cursor", /cursor/i],
  ["vscode", /vscode|visual studio code|copilot/i],
  ["windsurf", /windsurf|codeium/i],
  ["gemini", /gemini|google/i],
  ["raycast", /raycast/i],
  ["mcp-remote", /mcp-remote/i],
  ["python", /python|httpx|aiohttp/i],
  ["node", /node|undici|bun|deno/i],
  ["curl", /curl|wget/i],
];

export type McpUsageCall = { method: string; tool: string };

/** The client family of a User-Agent, from a fixed list; never the raw value. */
export function mcpClientFamily(userAgent: string | null | undefined): string {
  const value = String(userAgent || "");
  if (!value) return "none";
  for (const [family, pattern] of CLIENT_FAMILIES) {
    if (pattern.test(value)) return family;
  }
  return "other";
}

function usageCall(message: unknown): McpUsageCall | null {
  if (!message || typeof message !== "object") return null;
  const { method, params } = message as { method?: unknown; params?: unknown };
  if (typeof method !== "string" || !METHODS.has(method)) return null;
  if (!NAMED_METHODS.has(method)) return { method, tool: "" };
  const name = (params as { name?: unknown } | null | undefined)?.name;
  const names = method === "tools/call" ? TOOLS : PROMPTS;
  const tool = typeof name === "string" && names.has(name) ? name : "unknown";
  return { method, tool };
}

/** The counted calls in one JSON-RPC request body (a message or a batch). */
export function mcpUsageCalls(body: string): McpUsageCall[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  const messages = Array.isArray(parsed) ? parsed.slice(0, MCP_USAGE_BATCH_LIMIT) : [parsed];
  return messages.map(usageCall).filter((call): call is McpUsageCall => call !== null);
}

export function mcpUsageDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const UPSERT = `INSERT INTO mcp_usage_daily (day, method, tool, client, calls)
VALUES (?, ?, ?, ?, 1)
ON CONFLICT(day, method, tool, client) DO UPDATE SET calls = calls + 1`;

/** Add the calls to the day's counts. Never throws: counting must not fail a request. */
export async function recordMcpUsage(
  db: D1DatabaseLike | null,
  calls: McpUsageCall[],
  client: string,
  day: string = mcpUsageDay(),
): Promise<number> {
  if (!db || !calls.length) return 0;
  let written = 0;
  for (const call of calls) {
    try {
      await db.prepare(UPSERT).bind(day, call.method, call.tool, client).run();
      written += 1;
    } catch {
      // The table is absent until the migration is applied, and a failed
      // count is not worth a log line per request.
      return written;
    }
  }
  return written;
}
