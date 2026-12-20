/**
 * Pure MCP remote proxy helpers.
 *
 * Streamable HTTP proxy wiring, read-only tool filtering, local draft tool
 * blocking, and timeout fetch behavior live here. Network I/O stays in the
 * caller-provided MCP client transport.
 *
 * The public surface (`remote-proxy.js` / `@heyclaude/mcp/remote-proxy`)
 * re-exports everything below so existing imports stay unchanged.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListToolsRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { normalizeEndpointUrl, normalizeTimeoutMs } from "./endpoint-url.js";
import { packageVersion } from "./package-metadata.js";
import { SERVER_INFO, SERVER_INSTRUCTIONS } from "./server-info-lib.js";
import {
  draftIdentityFields,
  LOCAL_DRAFT_TOOL_NAMES,
  READ_ONLY_TOOL_NAMES,
} from "./registry.js";

function toError(error) {
  if (error instanceof Error) return error;
  return new Error(String(error));
}

function safeErrorMessage(error) {
  return toError(error).message || "Remote MCP request failed.";
}

export function createTimeoutFetch(timeoutMs) {
  return async (url, init = {}) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const inputSignal = init.signal;

    const abortFromInput = () => controller.abort();
    if (inputSignal) {
      if (inputSignal.aborted) controller.abort();
      else
        inputSignal.addEventListener("abort", abortFromInput, { once: true });
    }

    try {
      return await fetch(url, {
        ...init,
        redirect: "error",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
      if (inputSignal) {
        inputSignal.removeEventListener("abort", abortFromInput);
      }
    }
  };
}

function toolErrorResult(code, message) {
  const structuredContent = {
    ok: false,
    error: {
      code,
      message,
    },
  };
  return {
    isError: true,
    structuredContent,
    content: [
      {
        type: "text",
        text: JSON.stringify(structuredContent),
      },
    ],
  };
}

function invalidToolResult(name) {
  return toolErrorResult(
    "invalid_request",
    `Unknown or unsupported HeyClaude MCP tool: ${name}`,
  );
}

function localDraftToolResult(name) {
  return toolErrorResult(
    "local_only_tool",
    `${name} handles submission draft content and is only available in local artifact mode. Run heyclaude-mcp with --local --data-dir, or set HEYCLAUDE_DATA_DIR, before sending private draft fields.`,
  );
}

function errorToolResult(error) {
  const structuredContent = {
    ok: false,
    error: {
      code: "remote_mcp_error",
      message: safeErrorMessage(error),
    },
  };
  return {
    isError: true,
    structuredContent,
    content: [
      {
        type: "text",
        text: JSON.stringify(structuredContent),
      },
    ],
  };
}

/**
 * Whether a tool this package does not know may be forwarded. The server is
 * free to rename or add tools after a bridge is installed; one that it marks
 * read-only is forwarded so the installed bridge keeps working. A tool that
 * takes a submission draft (`fields`) is never forwarded: draft content stays
 * on this machine.
 */
export function forwardableUnknownTool(tool) {
  if (tool?.annotations?.readOnlyHint !== true) return false;
  const properties = tool?.inputSchema?.properties;
  return !(
    properties &&
    typeof properties === "object" &&
    Object.hasOwn(properties, "fields")
  );
}

function readOnlyToolDefinition(tool) {
  if (LOCAL_DRAFT_TOOL_NAMES.includes(tool?.name)) {
    // Listed, because its duplicate search can be forwarded.
    if (tool.name !== "submission_draft") return null;
    tool = {
      ...tool,
      description: `${tool.description || ""}${DRAFT_TOOL_BRIDGE_NOTE}`,
    };
  } else if (
    !READ_ONLY_TOOL_NAMES.includes(tool?.name) &&
    !forwardableUnknownTool(tool)
  ) {
    return null;
  }
  return {
    ...tool,
    annotations: {
      ...(tool.annotations || {}),
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  };
}

function parseTextToolPayload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

// The answer goes through as the server gave it. A structured copy is added
// only when the server sent text alone, so every answer has one.
function normalizeForwardedToolResult(result) {
  if (!result || typeof result !== "object") return result;
  if (result.structuredContent) return result;

  const parsed = parseTextToolPayload(result);
  return {
    ...result,
    structuredContent: parsed || { ok: result.isError !== true },
  };
}

/**
 * The draft tool reads private fields, so it runs only in local mode, with
 * one exception: a duplicate search, which is forwarded with the draft's
 * names and URLs alone. Returns the arguments to forward, or null.
 */
export function forwardableDraftCall(name, args) {
  if (name !== "submission_draft" || args?.action !== "duplicates") return null;
  return {
    action: "duplicates",
    fields: draftIdentityFields(args.fields),
    ...(args.duplicateLimit === undefined
      ? {}
      : { duplicateLimit: args.duplicateLimit }),
  };
}

const DRAFT_TOOL_BRIDGE_NOTE =
  " Through this bridge only action 'duplicates' runs, and it sends the draft's names and URLs alone; the other actions need local mode.";

export async function createRemoteMcpProxyServerFromClient(
  client,
  options = {},
) {
  const endpointUrl = normalizeEndpointUrl(options.url);
  const timeoutMs = normalizeTimeoutMs(options.timeoutMs);
  const remoteCapabilities = client.getServerCapabilities() || {};
  const remoteTools = await client.listTools(undefined, { timeout: timeoutMs });
  const toolDefinitions = remoteTools.tools
    .map(readOnlyToolDefinition)
    .filter(Boolean);
  const supportedToolNames = new Set(toolDefinitions.map((tool) => tool.name));
  const capabilities = {
    tools: {},
    ...(remoteCapabilities.resources ? { resources: {} } : {}),
    ...(remoteCapabilities.prompts ? { prompts: {} } : {}),
  };

  const server = new Server(SERVER_INFO, {
    capabilities,
    instructions: SERVER_INSTRUCTIONS,
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolDefinitions,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    let forwardedArguments = request.params.arguments || {};
    if (LOCAL_DRAFT_TOOL_NAMES.includes(name)) {
      const draftCall = supportedToolNames.has(name)
        ? forwardableDraftCall(name, forwardedArguments)
        : null;
      if (!draftCall) return localDraftToolResult(name);
      forwardedArguments = draftCall;
    }
    if (!supportedToolNames.has(name)) {
      return invalidToolResult(name);
    }

    try {
      const result = await client.callTool(
        {
          name,
          arguments: forwardedArguments,
        },
        undefined,
        { timeout: timeoutMs },
      );
      return normalizeForwardedToolResult(result);
    } catch (error) {
      return errorToolResult(error);
    }
  });

  if (remoteCapabilities.resources) {
    server.setRequestHandler(ListResourcesRequestSchema, async (request) =>
      client.listResources(request.params || {}, { timeout: timeoutMs }),
    );
    server.setRequestHandler(
      ListResourceTemplatesRequestSchema,
      async (request) =>
        client.listResourceTemplates(request.params || {}, {
          timeout: timeoutMs,
        }),
    );
    server.setRequestHandler(ReadResourceRequestSchema, async (request) =>
      client.readResource(request.params || {}, { timeout: timeoutMs }),
    );
  }

  if (remoteCapabilities.prompts) {
    server.setRequestHandler(ListPromptsRequestSchema, async (request) =>
      client.listPrompts(request.params || {}, { timeout: timeoutMs }),
    );
    server.setRequestHandler(GetPromptRequestSchema, async (request) =>
      client.getPrompt(request.params || {}, { timeout: timeoutMs }),
    );
  }

  server.onclose = () => {
    client.close().catch(() => {});
  };

  return { server, client, endpointUrl, timeoutMs };
}

export async function createRemoteMcpProxyServer(options = {}) {
  const endpointUrl = normalizeEndpointUrl(options.url);
  const timeoutMs = normalizeTimeoutMs(options.timeoutMs);
  const client = new Client({
    name: "heyclaude-mcp-stdio-proxy",
    version: packageVersion,
  });
  const remoteTransport = new StreamableHTTPClientTransport(endpointUrl, {
    fetch: createTimeoutFetch(timeoutMs),
    requestInit:
      process.env.DO_NOT_TRACK === "1" ? { headers: { dnt: "1" } } : undefined,
  });

  await client.connect(remoteTransport, { timeout: timeoutMs });
  return createRemoteMcpProxyServerFromClient(client, {
    url: endpointUrl,
    timeoutMs,
  });
}

export async function runRemoteStdioProxy(options = {}) {
  const { server } = await createRemoteMcpProxyServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
