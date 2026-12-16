import { describe, expect, it } from "vitest";

import {
  MARKETPLACE_NAME,
  buildMarketplace,
  buildPlugin,
  isPackagable,
  pluginName,
} from "../scripts/lib/plugin-marketplace.mjs";

const agent = (overrides: Record<string, unknown> = {}) => ({
  category: "agents",
  slug: "review-agent",
  title: "Review Agent - Agents",
  author: "JSONbored",
  description: "Reviews   diffs\nfor regressions.",
  dateAdded: "2026-01-02",
  tags: ["review", " ", "quality"],
  installable: false,
  body: "You review diffs.",
  ...overrides,
});

const command = (overrides: Record<string, unknown> = {}) => ({
  category: "commands",
  slug: "ship-it",
  title: "Ship It",
  author: "JSONbored",
  cardDescription: "Ships the branch.",
  description: "Long description.",
  contentUpdatedAt: "2026-03-04",
  commandSyntax: "/ship-it [target]",
  installCommand: "/ship-it",
  body: "Ship the current branch.",
  ...overrides,
});

describe("pluginName", () => {
  it("uses the slug without the words Claude Code reserves", () => {
    expect(pluginName("agents", "review-agent")).toBe("review-agent");
    expect(pluginName("agents", "Claude-MD_Manager")).toBe("md-manager");
    expect(pluginName("agents", "mcp-for-claude")).toBe("mcp-for");
    expect(pluginName("agents", "anthropic-anthropics-x")).toBe("x");
    expect(pluginName("commands", "cc-plugin-tools")).toBe("tools");
    expect(pluginName("commands", "claude")).toBe("commands");
    expect(pluginName("commands", "")).toBe("");
    expect(pluginName("commands", undefined)).toBe("");
  });
});

describe("isPackagable", () => {
  it("accepts first-party prompt entries only", () => {
    const authors = ["JSONbored"];
    expect(isPackagable(agent(), authors)).toBe(true);
    expect(isPackagable(command({ author: " JSONbored " }), authors)).toBe(
      true,
    );
    expect(isPackagable(agent({ author: "someone" }), authors)).toBe(false);
    expect(isPackagable(agent({ category: "hooks" }), authors)).toBe(false);
    expect(isPackagable(agent({ category: "toString" }), authors)).toBe(false);
    expect(isPackagable(undefined, authors)).toBe(false);
  });
});

describe("buildPlugin", () => {
  it("packages an agent as a subagent file with a manifest", () => {
    const plugin = buildPlugin(agent());
    expect(plugin?.entry).toEqual({
      name: "review-agent",
      source: "./plugins/review-agent",
      description: "Reviews diffs for regressions.",
    });
    expect(plugin?.files.map((file) => file.path)).toEqual([
      ".claude-plugin/plugin.json",
      "agents/review-agent.md",
    ]);
    expect(JSON.parse(plugin!.files[0].content)).toEqual({
      name: "review-agent",
      displayName: "Review Agent",
      description: "Reviews diffs for regressions.",
      version: "2026-01-02",
      author: { name: "HeyClaude", url: "https://heyclau.de" },
      homepage: "https://heyclau.de/entry/agents/review-agent",
      keywords: ["review", "quality"],
    });
    expect(plugin!.files[1].content).toMatch(/^---\nname: review-agent\n/);
    expect(plugin!.files[1].content.endsWith("You review diffs.\n")).toBe(true);
  });

  it("packages a command under its own file name", () => {
    const plugin = buildPlugin(command());
    expect(plugin?.files[1].path).toBe("commands/ship-it.md");
    const manifest = JSON.parse(plugin!.files[0].content);
    expect(manifest.description).toBe("Ships the branch.");
    expect(manifest.version).toBe("2026-03-04");
    expect(manifest.keywords).toEqual([]);
  });

  it("falls back to version 1 and returns null without a native file", () => {
    expect(
      JSON.parse(buildPlugin(agent({ dateAdded: undefined }))!.files[0].content)
        .version,
    ).toBe("1");
    expect(buildPlugin(command({ installable: false }))).toBeNull();
    expect(buildPlugin(agent({ body: "", copySnippet: "" }))).toBeNull();
    expect(buildPlugin(agent({ slug: "" }))).toBeNull();
    expect(buildPlugin(agent({ category: "hooks" }))).toBeNull();
  });
});

describe("buildMarketplace", () => {
  it("writes the marketplace file and each plugin's files, sorted by name", () => {
    const result = buildMarketplace(
      [
        command(),
        agent(),
        agent({ slug: "claude-review-agent" }),
        agent({ slug: "outsider", author: "someone" }),
        command({ slug: "no-file", installable: false }),
      ],
      { firstPartyAuthors: ["JSONbored"] },
    );
    expect(result.plugins).toEqual(["review-agent", "ship-it"]);
    expect(result.skipped).toEqual([
      {
        entry: "agents/claude-review-agent",
        reason: "name review-agent is taken",
      },
      { entry: "commands/no-file", reason: "no native file" },
    ]);
    expect(result.files.map((file) => file.path)).toEqual([
      ".claude-plugin/marketplace.json",
      "plugins/review-agent/.claude-plugin/plugin.json",
      "plugins/review-agent/agents/review-agent.md",
      "plugins/ship-it/.claude-plugin/plugin.json",
      "plugins/ship-it/commands/ship-it.md",
    ]);
    const marketplace = JSON.parse(result.files[0].content);
    expect(marketplace.name).toBe(MARKETPLACE_NAME);
    expect(marketplace.owner).toEqual({
      name: "HeyClaude",
      url: "https://heyclau.de",
    });
    expect(
      marketplace.plugins.map((plugin: { name: string }) => plugin.name),
    ).toEqual(["review-agent", "ship-it"]);
  });
});
