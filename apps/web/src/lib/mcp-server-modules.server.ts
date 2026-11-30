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

const noArtifacts = {
  readJsonArtifact: async () => {
    throw new Error("The MCP warm-up reads no registry artifact");
  },
  readTextArtifact: async () => {
    throw new Error("The MCP warm-up reads no registry artifact");
  },
};

export async function warmMcpServer(): Promise<number> {
  const [{ createHeyClaudeMcpServer }, { WebStandardStreamableHTTPServerTransport }] =
    await loadMcpServerModules();
  let answered = 0;
  for (const message of WARMUP_MESSAGES) {
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const server = createHeyClaudeMcpServer(noArtifacts);
    await server.connect(transport);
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
    await server.close();
    if (response.ok) answered += 1;
  }
  return answered;
}
