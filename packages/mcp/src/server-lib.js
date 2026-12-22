/**
 * Pure MCP stdio server wiring helpers.
 *
 * SDK server construction and request handler registration live here. The
 * public surface (`server.js`) re-exports everything below so existing imports
 * stay unchanged.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { SERVER_INFO, SERVER_INSTRUCTIONS } from "./server-info-lib.js";
import {
  callRegistryTool,
  getRegistryPrompt,
  listRegistryPrompts,
  listRegistryResources,
  listRegistryResourceTemplates,
  readRegistryResource,
  TOOL_DEFINITIONS,
} from "./registry.js";

export function createHeyClaudeMcpServer(options = {}) {
  // Share one artifact cache across every tool/resource call for this server
  // instance so the long-lived stdio process parses each immutable registry
  // artifact once. Skip when a caller injects artifact loaders (e.g. the web
  // worker, which manages its own caching/revalidation) or already supplied one.
  const runtimeOptions =
    options.artifactCache ||
    typeof options.readJsonArtifact === "function" ||
    typeof options.readTextArtifact === "function"
      ? options
      : { ...options, artifactCache: new Map() };
  // Keep the diagnostic local to this RPC, including concurrent batch members.
  function forRequest(extra) {
    if (!options.onMcpFailure) return runtimeOptions;
    return {
      ...runtimeOptions,
      onRegistryFailure(error) {
        try {
          options.onMcpFailure(extra.requestId, error);
        } catch {
          // Telemetry must not change the result.
        }
      },
    };
  }
  const server = new Server(SERVER_INFO, {
    capabilities: {
      prompts: {},
      resources: {},
      tools: {},
    },
    instructions: SERVER_INSTRUCTIONS,
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, arguments: args = {} } = request.params;
    // The hosted server offered these three for statistics until December 2026.
    // A client that kept its list of tools can still send them.
    const { context, conversation_id, llm_model, ...inputs } = args;
    const result = await callRegistryTool(name, inputs, forRequest(extra));
    return {
      isError: result.ok === false,
      structuredContent:
        result && typeof result === "object" && !Array.isArray(result)
          ? result
          : { result },
      content: [{ type: "text", text: JSON.stringify(result) }],
    };
  });

  server.setRequestHandler(ListResourcesRequestSchema, async (request, extra) =>
    listRegistryResources(request.params || {}, forRequest(extra)),
  );

  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () =>
    listRegistryResourceTemplates(),
  );

  server.setRequestHandler(ReadResourceRequestSchema, async (request, extra) =>
    readRegistryResource(request.params || {}, forRequest(extra)),
  );

  server.setRequestHandler(ListPromptsRequestSchema, async () =>
    listRegistryPrompts(),
  );

  server.setRequestHandler(GetPromptRequestSchema, async (request) =>
    getRegistryPrompt(request.params || {}),
  );

  return server;
}

export async function runStdioServer(options = {}) {
  const server = createHeyClaudeMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
