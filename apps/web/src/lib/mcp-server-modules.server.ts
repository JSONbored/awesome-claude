// The MCP server's modules (@heyclaude/mcp's registry tools and the SDK's Streamable HTTP transport) are about 90 ms
// of evaluation, and the first request through them about 18 ms more while the schemas and handlers warm up
// (measured in Node). Workers Free allow 10 ms of CPU a request, so both are paid while the Worker starts
// (src/server.ts runs warmMcpServer as startup work, which Workers allow 1 s of) instead of in the first MCP request
// an isolate serves. A failure there only leaves the work to the first request, as before.

type McpServerModules = [
  typeof import("@heyclaude/mcp/server"),
  typeof import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"),
];

let modules: Promise<McpServerModules> | undefined;

export function loadMcpServerModules(): Promise<McpServerModules> {
  if (!modules) {
    const pending = Promise.all([
      import("@heyclaude/mcp/server"),
      import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"),
    ]);
    modules = pending;
    pending.catch(() => {
      if (modules === pending) modules = undefined;
    });
  }
  return modules;
}

const WARMUP_ORIGIN = "https://mcp-warmup.invalid";

// Requests that read no registry artifact: they exercise the transport, the JSON-RPC schemas and the list handlers.
const WARMUP_MESSAGES = [
  {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "heyclaude-warmup", version: "1" },
    },
  },
  { jsonrpc: "2.0", id: 2, method: "tools/list" },
  { jsonrpc: "2.0", id: 3, method: "prompts/list" },
  { jsonrpc: "2.0", id: 4, method: "resources/templates/list" },
];

// Run once the registry artifacts are primed (src/lib/registry-bundled-artifacts.server.ts): a search builds the
// ranking's per-entry text for the whole index, so the first real search pays only for its own query.
const WARMUP_SEARCH = {
  jsonrpc: "2.0",
  id: 5,
  method: "tools/call",
  params: { name: "registry.search", arguments: { query: "mcp server" } },
};

const noArtifacts = {
  readJsonArtifact: async () => {
    throw new Error("The MCP warm-up reads no registry artifact");
  },
  readTextArtifact: async () => {
    throw new Error("The MCP warm-up reads no registry artifact");
  },
};

export async function warmMcpServer(
  artifacts: Parameters<
    typeof import("@heyclaude/mcp/server").createHeyClaudeMcpServer
  >[0] = noArtifacts,
): Promise<number> {
  const [{ createHeyClaudeMcpServer }, { WebStandardStreamableHTTPServerTransport }] =
    await loadMcpServerModules();
  let answered = 0;
  const messages =
    artifacts === noArtifacts ? WARMUP_MESSAGES : [...WARMUP_MESSAGES, WARMUP_SEARCH];
  // These synthetic requests share tool registrations. Each request still gets a fresh stateless transport.
  const server = createHeyClaudeMcpServer(artifacts);
  for (const message of messages) {
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(
        new Request(`${WARMUP_ORIGIN}/api/mcp`, {
          method: "POST",
          headers: {
            accept: "application/json, text/event-stream",
            "content-type": "application/json",
          },
          body: JSON.stringify(message),
        }),
      );
      await response.text();
      if (response.ok) answered += 1;
    } finally {
      await server.close();
    }
  }
  return answered;
}
