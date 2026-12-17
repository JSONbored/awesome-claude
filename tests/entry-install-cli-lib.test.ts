import { describe, expect, it } from "vitest";

import { entryInstallCli } from "../apps/web/src/lib/entry-install-cli-lib";

const mcp = {
  category: "mcp",
  slug: "docs",
  title: "Docs",
  configSnippet: JSON.stringify({
    mcpServers: { docs: { command: "npx", args: ["-y", "docs-mcp"] } },
  }),
};

describe("entryInstallCli", () => {
  it("offers a command for every client that can install an MCP entry", () => {
    const cli = entryInstallCli(mcp);
    expect(cli?.clients.map((client) => client.id)).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "gemini",
    ]);
    expect(cli?.commands["claude-code"]).toBe(
      "npx -y @heyclaude/mcp install mcp/docs --write",
    );
    expect(cli?.commands.cursor).toBe(
      "npx -y @heyclaude/mcp install mcp/docs --client cursor --write",
    );
    expect(cli?.stackHref).toBe("/stack?ids=mcp/docs");
  });

  it("offers rules to the four clients that load rule files", () => {
    const cli = entryInstallCli({
      category: "rules",
      slug: "no-secrets",
      title: "No secrets",
      body: "Never commit secrets.",
    });
    expect(cli?.clients.map((client) => client.id)).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "windsurf",
    ]);
  });

  it("offers an agent with a body to Claude Code and Codex, and none without one", () => {
    const agent = {
      category: "agents",
      slug: "reviewer",
      title: "Reviewer",
      description: "Reviews a diff.",
      body: "## Content\n\nYou review the diff and report defects.\n",
    };
    expect(entryInstallCli(agent)?.clients.map((client) => client.id)).toEqual([
      "claude-code",
      "codex",
    ]);
    expect(entryInstallCli({ ...agent, body: "" })).toBeNull();
  });

  it("returns null for entries the install command cannot write", () => {
    expect(
      entryInstallCli({ category: "hooks", slug: "lint", title: "Lint" }),
    ).toBeNull();
    expect(
      entryInstallCli({
        category: "mcp",
        slug: "no-config",
        title: "No config",
      }),
    ).toBeNull();
  });
});
