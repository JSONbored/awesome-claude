/**
 * Pure MCP client setup snippets and response envelope.
 *
 * Shared install/setup config shapes live here. Runtime handlers stay in
 * `registry.js`.
 */

export const CLIENT_SETUP_NOTES = [
  "The public endpoint is read-only and does not need an API key.",
  "Submission tools prepare maintainer-reviewed PR-first drafts; they do not open GitHub issues.",
  "The stdio bridge defaults to heyclau.de; heyclaude-mcp --url selects a different endpoint.",
];

/**
 * Build the full client setup snippet map for a normalized endpoint URL.
 *
 * @param {string} endpointUrl Normalized streamable HTTP endpoint.
 * @returns {Record<string, unknown>}
 */
export function buildClientSetupSnippets(endpointUrl) {
  return {
    "claude-code": {
      label: "Claude Code remote MCP",
      cli: [
        "claude",
        "mcp",
        "add",
        "--transport",
        "http",
        "heyclaude",
        endpointUrl,
      ],
      configPath: ".mcp.json",
      configNote:
        "Run the cli command, or add the config to the project's .mcp.json to share it with the repository.",
      config: {
        mcpServers: {
          heyclaude: {
            type: "http",
            url: endpointUrl,
          },
        },
      },
    },
    codex: {
      label: "Codex remote MCP",
      cli: ["codex", "mcp", "add", "heyclaude", "--url", endpointUrl],
      configToml: `[mcp_servers.heyclaude]\nurl = ${JSON.stringify(endpointUrl)}`,
      configNote:
        "Use configToml in Codex. The JSON config is for clients that support mcpServers and launch the stdio bridge.",
      config: {
        mcpServers: {
          heyclaude: {
            command: "npx",
            args: ["-y", "@heyclaude/mcp"],
          },
        },
      },
    },
    "claude-desktop": {
      label: "Claude Desktop stdio bridge",
      config: {
        mcpServers: {
          heyclaude: {
            command: "npx",
            args: ["-y", "@heyclaude/mcp"],
          },
        },
      },
    },
    cursor: {
      label: "Cursor remote MCP",
      config: {
        mcpServers: {
          heyclaude: {
            url: endpointUrl,
          },
        },
      },
    },
    windsurf: {
      label: "Devin Desktop (once Windsurf) remote MCP",
      configPath: "~/.config/devin/mcp_config.json",
      configNote: "On Windows, it is %AppData%\\devin\\mcp_config.json.",
      config: {
        mcpServers: {
          heyclaude: {
            url: endpointUrl,
          },
        },
      },
    },
    vscode: {
      label: "VS Code remote MCP",
      configPath: ".mcp.json",
      configNote:
        "Copilot in VS Code reads .mcp.json in the project and ~/.copilot/mcp-config.json.",
      config: {
        mcpServers: {
          heyclaude: {
            type: "http",
            url: endpointUrl,
            tools: ["*"],
          },
        },
      },
    },
    "remote-http": {
      label: "Streamable HTTP endpoint",
      endpointUrl,
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
    },
  };
}

/** @type {typeof buildClientSetupSnippets} */
export const CLIENT_SETUP_SNIPPETS = buildClientSetupSnippets;

/**
 * Build the ok envelope for install.setup.
 *
 * @param {{ endpointUrl: string, client?: string }} params
 * @returns {{
 *   ok: true,
 *   endpointUrl: string,
 *   apiKeyRequired: false,
 *   selectedClient: string,
 *   snippets: Record<string, unknown>,
 *   notes: string[],
 * }}
 */
export function buildClientSetupResponse({ endpointUrl, client = "" }) {
  const snippets = buildClientSetupSnippets(endpointUrl);
  return {
    ok: true,
    endpointUrl,
    apiKeyRequired: false,
    selectedClient: client,
    snippets: client ? { [client]: snippets[client] } : snippets,
    notes: CLIENT_SETUP_NOTES,
  };
}
