import { describe, expect, it } from "vitest";

import {
  claudeCodeMcpCommand,
  cursorMcpInstallLink,
  MCP_TOOL_FAMILIES,
  mcpConnectSnippets,
  vscodeMcpInstallLink,
} from "../apps/web/src/lib/mcp-connect-lib";
import { buildClientSetupSnippets } from "../packages/mcp/src/registry-client-setup-lib.js";
import { READ_ONLY_TOOL_NAMES } from "../packages/mcp/src/registry-tools-lib.js";

const ENDPOINT = "https://heyclau.de/api/mcp";

describe("mcp connect lib", () => {
  const snippets = mcpConnectSnippets(ENDPOINT);
  const byId = (id: string) => snippets.find((item) => item.id === id)!.snippet;
  const fromServer = buildClientSetupSnippets(ENDPOINT) as Record<
    string,
    { cli?: string[]; config?: unknown }
  >;

  it("gives the same commands the MCP server gives", () => {
    expect(claudeCodeMcpCommand(ENDPOINT)).toBe(
      fromServer["claude-code"].cli!.join(" "),
    );
    expect(byId("claude-code")).toBe(claudeCodeMcpCommand(ENDPOINT));
    expect(byId("codex")).toBe(fromServer.codex.cli!.join(" "));
  });

  it("gives the same client configs the MCP server gives", () => {
    for (const id of ["cursor", "vscode", "windsurf", "claude-desktop"]) {
      expect(JSON.parse(byId(id))).toEqual(fromServer[id].config);
    }
    expect(byId("remote-http")).toBe(ENDPOINT);
  });

  it("puts the remote endpoint first and the local bridge after it", () => {
    expect(snippets.map((item) => item.id)).toEqual([
      "claude-code",
      "cursor",
      "vscode",
      "windsurf",
      "codex",
      "claude-desktop",
      "remote-http",
    ]);
    expect(byId("claude-code")).not.toContain("npx");
  });

  it("builds a Cursor link whose config decodes to the remote server", () => {
    const url = new URL(cursorMcpInstallLink(ENDPOINT));
    expect(url.protocol).toBe("cursor:");
    expect(url.searchParams.get("name")).toBe("heyclaude");
    expect(JSON.parse(atob(url.searchParams.get("config")!))).toEqual({
      url: ENDPOINT,
    });
  });

  it("builds a VS Code link whose config decodes to the remote server", () => {
    const link = vscodeMcpInstallLink(ENDPOINT);
    expect(link.startsWith("vscode:mcp/install?")).toBe(true);
    expect(
      JSON.parse(decodeURIComponent(link.slice("vscode:mcp/install?".length))),
    ).toEqual({ name: "heyclaude", type: "http", url: ENDPOINT });
  });

  it("lists exactly the tools the server exposes, once each", () => {
    const names = MCP_TOOL_FAMILIES.flatMap((family) =>
      family.tools.map((tool) => tool.name),
    );
    expect([...names].sort()).toEqual([...READ_ONLY_TOOL_NAMES].sort());
    expect(new Set(names).size).toBe(names.length);
  });
});
