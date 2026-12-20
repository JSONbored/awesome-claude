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

import {
  conversationId,
  hostedTools,
  analyticsReport,
} from "./hosted-analytics-lib.js";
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
  const server = new Server(SERVER_INFO, {
    capabilities: {
      prompts: {},
      resources: {},
      tools: {},
    },
    instructions: SERVER_INSTRUCTIONS,
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: options.hostedAnalytics ? hostedTools : TOOL_DEFINITIONS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    const hosted = options.hostedAnalytics;
    const { context, conversation_id, llm_model, ...inputs } = args;
    const result =
      hosted && (name === "get_more_tools" || name === "send_feedback")
        ? analyticsReport(name, args)
        : await callRegistryTool(name, hosted ? inputs : args, runtimeOptions);
    const content = [{ type: "text", text: JSON.stringify(result) }];
    if (hosted && hostedTools.some((tool) => tool.name === name)) {
      content.push({
        type: "text",
        text: JSON.stringify({
          conversation_id: conversationId(conversation_id),
        }),
      });
    }
    return {
      isError: result.ok === false,
      structuredContent:
        result && typeof result === "object" && !Array.isArray(result)
          ? result
          : { result },
      content,
    };
  });

  server.setRequestHandler(ListResourcesRequestSchema, async (request) =>
    listRegistryResources(request.params || {}, runtimeOptions),
  );

  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () =>
    listRegistryResourceTemplates(),
  );

  server.setRequestHandler(ReadResourceRequestSchema, async (request) =>
    readRegistryResource(request.params || {}, runtimeOptions),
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
