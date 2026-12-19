/**
 * How to connect a client to the hosted HeyClaude MCP server.
 *
 * The remote endpoint needs no key and no local process, so every client that
 * speaks Streamable HTTP gets it directly. The stdio bridge stays as the
 * fallback for clients that only launch local commands. The config shapes match
 * `buildClientSetupSnippets` in the MCP package, which a test compares.
 */

export const MCP_SERVER_NAME = "heyclaude";

export type McpConnectSnippet = {
  /** Stable id, also the platform mark name where one exists. */
  id: string;
  client: string;
  /** Where the snippet goes, shown above it. */
  where: string;
  snippet: string;
};

export type McpToolFamily = {
  id: string;
  label: string;
  tools: Array<{ name: string; summary: string }>;
};

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** `claude mcp add` for the remote endpoint. */
export function claudeCodeMcpCommand(endpointUrl: string): string {
  return `claude mcp add --transport http ${MCP_SERVER_NAME} ${endpointUrl}`;
}

/** Cursor's install link: the server config as base64 JSON. */
export function cursorMcpInstallLink(endpointUrl: string): string {
  const config = btoa(JSON.stringify({ url: endpointUrl }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_SERVER_NAME}&config=${encodeURIComponent(config)}`;
}

/** VS Code's install link: the server config as URL-encoded JSON. */
export function vscodeMcpInstallLink(endpointUrl: string): string {
  const config = { name: MCP_SERVER_NAME, type: "http", url: endpointUrl };
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify(config))}`;
}

/** Copyable setup for each client, remote endpoint first. */
export function mcpConnectSnippets(endpointUrl: string): McpConnectSnippet[] {
  return [
    {
      id: "claude-code",
      client: "Claude Code",
      where: "Run in a terminal",
      snippet: claudeCodeMcpCommand(endpointUrl),
    },
    {
      id: "cursor",
      client: "Cursor",
      where: "~/.cursor/mcp.json or .cursor/mcp.json",
      snippet: json({ mcpServers: { [MCP_SERVER_NAME]: { url: endpointUrl } } }),
    },
    {
      id: "vscode",
      client: "VS Code",
      where: ".vscode/mcp.json",
      snippet: json({ servers: { [MCP_SERVER_NAME]: { type: "http", url: endpointUrl } } }),
    },
    {
      id: "windsurf",
      client: "Windsurf",
      where: "~/.codeium/windsurf/mcp_config.json",
      snippet: json({ mcpServers: { [MCP_SERVER_NAME]: { serverUrl: endpointUrl } } }),
    },
    {
      id: "codex",
      client: "Codex",
      where: "Run in a terminal",
      snippet: `codex mcp add ${MCP_SERVER_NAME} --url ${endpointUrl}`,
    },
    {
      id: "claude-desktop",
      client: "Claude Desktop",
      where: "claude_desktop_config.json (local bridge)",
      snippet: json({
        mcpServers: { [MCP_SERVER_NAME]: { command: "npx", args: ["-y", "@heyclaude/mcp"] } },
      }),
    },
    {
      id: "remote-http",
      client: "Remote HTTP",
      where: "Any client that takes a Streamable HTTP URL",
      snippet: endpointUrl,
    },
  ];
}

/** The server's nine tools, grouped by what a person uses them for. */
export const MCP_TOOL_FAMILIES: McpToolFamily[] = [
  {
    id: "find",
    label: "Find",
    tools: [
      { name: "search", summary: "Search or list entries by keyword, category, platform or tag." },
      { name: "recommend", summary: "Describe a task and get the best-fitting entries." },
    ],
  },
  {
    id: "inspect",
    label: "Inspect",
    tools: [
      { name: "entry", summary: "Read one entry in full, its copyable asset or related entries." },
      { name: "compare", summary: "Put two or more entries side by side." },
      { name: "trust", summary: "Check source, safety and privacy notes before installing." },
    ],
  },
  {
    id: "install",
    label: "Install",
    tools: [
      { name: "install", summary: "Get exact install steps and config for your client." },
      { name: "about", summary: "Server details, directory stats, feeds and connect configs." },
    ],
  },
  {
    id: "contribute",
    label: "Contribute",
    tools: [
      { name: "submission_guide", summary: "Read the listing criteria and the entry format." },
      {
        name: "submission_draft",
        summary: "Check a draft entry and prepare it as a pull request for review.",
      },
    ],
  },
];
