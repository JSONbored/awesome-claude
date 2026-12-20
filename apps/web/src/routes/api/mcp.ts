import { createApiFileRoute } from "@/lib/api/file-route";

import { getApiRouteDefinition } from "@/lib/api/contracts";
import { apiError, enforceApiRateLimit, getApiRequestId } from "@/lib/api/router";
import {
  BodyTooLargeError,
  hasJsonContentType,
  isAllowedOrigin,
  readRequestTextWithinLimit,
} from "@/lib/api-security";
import { logApiError, logApiWarn } from "@/lib/api-logs";
import {
  getCloudflareBinding,
  getCloudflareRuntime,
  getEnvString,
} from "@/lib/cloudflare-env.server";
import { getSiteDb } from "@/lib/db";
import { applyMcpHeaders } from "@/lib/mcp-headers-lib";
import { createMcpArtifactReaders } from "@/lib/mcp-artifact-readers-lib";
import {
  mcpAnalyticsEvents,
  mcpRejectedEvent,
  sendMcpAnalytics,
  type McpAnalyticsEvent,
} from "@/lib/mcp-posthog-lib";
import { loadMcpServerModules } from "@/lib/mcp-server-modules.server";
import { mcpClientFamily, mcpUsageCalls, recordMcpUsage } from "@/lib/mcp-usage-lib";

const route = getApiRouteDefinition("mcp.streamable");

type StaticAssetsBinding = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

function mcpError(
  request: Request,
  code: string,
  status: number,
  requestId: string,
  message?: string,
) {
  logApiWarn(request, `${route.id}.${code}`);
  sendAnalytics(request, new Date(), () => [mcpRejectedEvent(code, status)]);
  return applyMcpHeaders(apiError(code, status, { requestId, message }));
}

function mcpMethodNotAllowed() {
  return applyMcpHeaders(
    new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed." },
        id: null,
      }),
      {
        status: 405,
        headers: {
          allow: "POST, DELETE, OPTIONS",
          "content-type": "application/json",
        },
      },
    ),
  );
}

// Count the request after the response has gone, on the Worker's waitUntil.
// Without one (local dev, tests) nothing is counted.
function countMcpUsage(request: Request, body: string) {
  try {
    const ctx = getCloudflareRuntime()?.ctx as
      { waitUntil?: (promise: Promise<unknown>) => void } | null | undefined;
    if (typeof ctx?.waitUntil !== "function") return;
    const calls = mcpUsageCalls(body);
    if (!calls.length) return;
    const client = mcpClientFamily(request.headers.get("user-agent"));
    ctx.waitUntil(recordMcpUsage(getSiteDb(), calls, client));
  } catch {
    // Counting must never fail a request.
  }
}

function waitUntil(): ((promise: Promise<unknown>) => void) | null {
  const ctx = getCloudflareRuntime()?.ctx as
    { waitUntil?: (promise: Promise<unknown>) => void } | null | undefined;
  return typeof ctx?.waitUntil === "function" ? (promise) => ctx.waitUntil!(promise) : null;
}

// PostHog MCP analytics (lib/mcp-posthog-lib.ts), sent after the response has gone. Off without
// POSTHOG_PROJECT_TOKEN, and without a waitUntil (local dev, tests).
function sendAnalytics(
  request: Request,
  startedAt: Date,
  events: () => McpAnalyticsEvent[] | Promise<McpAnalyticsEvent[]>,
) {
  try {
    const token = getEnvString("POSTHOG_PROJECT_TOKEN");
    const defer = token ? waitUntil() : null;
    if (!defer) return;
    const config = {
      token,
      host: getEnvString("POSTHOG_HOST"),
      key: getEnvString("MCP_ANALYTICS_KEY", "NEWSLETTER_CONFIRM_SECRET"),
    };
    const caller = {
      userAgent: request.headers.get("user-agent"),
      address: request.headers.get("cf-connecting-ip") ?? "",
      protocolVersion: request.headers.get("mcp-protocol-version"),
      startedAt,
    };
    defer(
      Promise.resolve()
        .then(events)
        .then((list) => sendMcpAnalytics(config, caller, list))
        .catch(() => undefined),
    );
  } catch {
    // Analytics must never fail a request.
  }
}

// Report a served request. The response is copied only when analytics is on, and a failure here leaves the
// response as it is.
function reportMcpResponse(request: Request, startedAt: Date, body: string, response: Response) {
  try {
    if (!body || !getEnvString("POSTHOG_PROJECT_TOKEN") || !waitUntil()) return;
    const durationMs = Date.now() - startedAt.getTime();
    const status = response.status;
    const copy = response.clone();
    sendAnalytics(request, startedAt, async () => {
      const [responseText, { TOOL_DEFINITIONS }] = await Promise.all([
        copy.text().catch(() => ""),
        import("@heyclaude/mcp/registry"),
      ]);
      const toolNames = new Set(TOOL_DEFINITIONS.map((tool) => tool.name));
      return mcpAnalyticsEvents(body, { status, durationMs, responseText }, toolNames);
    });
  } catch {
    // Analytics must never fail a request.
  }
}

async function validateMcpRequest(request: Request) {
  const requestId = getApiRequestId(request);
  if (route.originCheck && !isAllowedOrigin(request)) {
    return mcpError(request, "forbidden_origin", 403, requestId);
  }
  if (request.method === "POST" && !hasJsonContentType(request)) {
    return mcpError(request, "invalid_content_type", 415, requestId);
  }

  let checkedRequest = request;
  let usageBody = "";
  if (request.method === "POST" && route.bodyLimitBytes) {
    try {
      const body = await readRequestTextWithinLimit(request, route.bodyLimitBytes);
      checkedRequest = new Request(request.url, {
        method: request.method,
        headers: request.headers,
        body,
      });
      usageBody = body;
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return mcpError(request, "payload_too_large", 413, requestId);
      }
      throw error;
    }
  }

  if (await enforceApiRateLimit(route, request)) {
    return mcpError(request, "rate_limited", 429, requestId);
  }

  if (usageBody) countMcpUsage(request, usageBody);

  return { request: checkedRequest, body: usageBody };
}

async function handleMcpRequest(request: Request) {
  const validationResult = await validateMcpRequest(request);
  if (validationResult instanceof Response) return validationResult;
  const checkedRequest = validationResult.request;
  const startedAt = new Date();

  try {
    const url = new URL(checkedRequest.url);
    const host = url.host;
    const artifactReaders = createMcpArtifactReaders(
      url.origin,
      getCloudflareBinding<StaticAssetsBinding>("ASSETS"),
    );
    const [{ createHeyClaudeMcpServer }, { WebStandardStreamableHTTPServerTransport }] =
      await loadMcpServerModules();
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      enableDnsRebindingProtection: true,
      allowedHosts: [host],
    });
    const server = createHeyClaudeMcpServer(artifactReaders);

    await server.connect(transport);
    const response = await transport.handleRequest(checkedRequest);
    reportMcpResponse(request, startedAt, validationResult.body, response);
    return applyMcpHeaders(response);
  } catch (error) {
    logApiError(request, `${route.id}.unhandled_error`, {
      error: error instanceof Error ? error.message : "unknown",
    });
    return applyMcpHeaders(
      apiError("internal_error", 500, { requestId: getApiRequestId(request) }),
    );
  }
}

export function OPTIONS(request: Request) {
  if (route.originCheck && !isAllowedOrigin(request)) {
    return mcpError(request, "forbidden_origin", 403, getApiRequestId(request));
  }
  return applyMcpHeaders(new Response(null, { status: 204 }));
}

export function GET() {
  return mcpMethodNotAllowed();
}

export function POST(request: Request) {
  return handleMcpRequest(request);
}

export function DELETE(request: Request) {
  return handleMcpRequest(request);
}

export const Route = createApiFileRoute("/api/mcp")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => OPTIONS(request),
      GET: async () => GET(),
      POST: async ({ request }) => POST(request),
      DELETE: async ({ request }) => DELETE(request),
    },
  },
});
