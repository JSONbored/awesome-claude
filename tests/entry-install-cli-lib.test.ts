import { describe, expect, it } from "vitest";

import { entryInstallCli } from "../apps/web/src/lib/entry-install-cli-lib";
import { buildEntryFromRegistry } from "../apps/web/src/lib/entry-normalize-lib";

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

  it("leaves out an app that the server does not support", () => {
    const entry = buildEntryFromRegistry(
      {
        ...mcp,
        supportedPlatforms: ["claude-code", "claude-desktop", "codex"],
      },
      { author: "" },
    );
    const cli = entryInstallCli({ ...entry });
    expect(cli?.clients.map((client) => client.id)).toEqual([
      "claude-code",
      "codex",
    ]);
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

  it("offers a hook for Claude Code and says the command asks first", () => {
    const cli = entryInstallCli({
      category: "hooks",
      slug: "lint",
      title: "Lint",
      scriptBody: "#!/usr/bin/env bash\necho lint",
      configSnippet: JSON.stringify({
        hooks: {
          Stop: [
            {
              hooks: [
                {
                  type: "command",
                  command: "${CLAUDE_PROJECT_DIR}/.claude/hooks/lint.sh",
                },
              ],
            },
          ],
        },
      }),
    });
    expect(cli?.clients.map((client) => client.id)).toEqual(["claude-code"]);
    expect(cli?.commands["claude-code"]).toBe(
      "npx -y @heyclaude/mcp install hooks/lint --write",
    );
    expect(cli?.asksFirst).toEqual({ "claude-code": true });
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

describe("collectionInstallCli", () => {
  const collection = {
    category: "collections",
    slug: "review-kit",
    title: "Review Kit",
    items: [
      { category: "mcp", slug: "docs" },
      { category: "rules", slug: "no-secrets" },
      { category: "hooks", slug: "lint" },
      { category: "mcp", slug: "docs" },
      { category: "../x", slug: "bad" },
    ],
  };

  it("builds one command per client from the collection's entries", async () => {
    const { collectionInstallCli } =
      await import("../apps/web/src/lib/entry-install-cli-lib");
    const cli = collectionInstallCli(collection);
    expect(cli?.commands["claude-code"]).toBe(
      "npx -y @heyclaude/mcp install mcp/docs,rules/no-secrets,hooks/lint --write",
    );
    expect(cli?.asksFirst).toMatchObject({
      "claude-code": true,
      cursor: false,
    });
    expect(cli?.commands.windsurf).toBe(
      "npx -y @heyclaude/mcp install rules/no-secrets --client windsurf --write",
    );
    expect(cli?.collection).toEqual({
      total: 3,
      installable: {
        "claude-code": 3,
        codex: 2,
        cursor: 2,
        windsurf: 1,
        gemini: 1,
      },
    });
    expect(cli?.stackHref).toBe(
      "/stack?ids=mcp/docs,rules/no-secrets,hooks/lint&name=Review+Kit",
    );
  });

  it("reads items in the page's string form the same way", async () => {
    const { collectionInstallCli } =
      await import("../apps/web/src/lib/entry-install-cli-lib");
    const cli = collectionInstallCli({
      ...collection,
      items: [
        "mcp/docs",
        "rules/no-secrets",
        "hooks/lint",
        "mcp/docs",
        "a/b/c",
        "nope",
      ],
    });
    expect(cli?.commands["claude-code"]).toBe(
      "npx -y @heyclaude/mcp install mcp/docs,rules/no-secrets,hooks/lint --write",
    );
    expect(cli?.collection?.total).toBe(3);
  });

  it("builds a command for a real collection as the entry page loads it", async () => {
    const { normalizeItems } =
      await import("../apps/web/src/lib/entry-normalize-lib");
    const { collectionInstallCli } =
      await import("../apps/web/src/lib/entry-install-cli-lib");
    const items = normalizeItems([
      { category: "commands", slug: "frontend-visual-qa" },
      { category: "mcp", slug: "playwright-mcp-server" },
    ]);
    expect(
      collectionInstallCli({
        category: "collections",
        slug: "qa",
        title: "QA",
        items,
      })?.commands["claude-code"],
    ).toBe(
      "npx -y @heyclaude/mcp install commands/frontend-visual-qa,mcp/playwright-mcp-server --write",
    );
  });

  it("returns nothing for other categories and for collections with nothing to install", async () => {
    const { collectionInstallCli } =
      await import("../apps/web/src/lib/entry-install-cli-lib");
    expect(
      collectionInstallCli({ ...collection, category: "guides" }),
    ).toBeNull();
    expect(
      collectionInstallCli({ category: "collections", slug: "empty" }),
    ).toBeNull();
    expect(
      collectionInstallCli({
        category: "collections",
        slug: "skills-only",
        items: [{ category: "skills", slug: "write-tests" }],
      }),
    ).toBeNull();
  });
});
