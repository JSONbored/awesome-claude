import { describe, expect, it } from "vitest";

import {
  MARKETPLACE_NAME,
  MARKETPLACE_SOURCE,
  buildMarketplace,
  buildPlugin,
  checkMarketplaceFiles,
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
      "README.md",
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

describe("the published marketplace", () => {
  const build = () =>
    buildMarketplace([command({ cardDescription: "Ships a | b." }), agent()], {
      firstPartyAuthors: ["JSONbored"],
    }).files;
  const without = (suffix: string) =>
    build().filter((file) => !file.path.endsWith(suffix));
  const withMarketplace = (change: (value: any) => void) =>
    build().map((file) => {
      if (file.path !== ".claude-plugin/marketplace.json") return file;
      const value = JSON.parse(file.content);
      change(value);
      return { ...file, content: JSON.stringify(value) };
    });

  it("tells readers how to add it and lists each plugin", () => {
    const readme = build().find((file) => file.path === "README.md")!.content;
    expect(readme).toContain(`/plugin marketplace add ${MARKETPLACE_SOURCE}`);
    expect(readme).toContain(`/plugin install <name>@${MARKETPLACE_NAME}`);
    expect(readme).toContain("## Plugins (2)");
    expect(readme).toContain(
      "| `review-agent` | Reviews diffs for regressions. |",
    );
    expect(readme).toContain("| `ship-it` | Ships a \\| b. |");
  });

  it("passes its own consistency check", () => {
    expect(checkMarketplaceFiles(build())).toEqual([]);
  });

  it("reports a missing or unreadable marketplace file", () => {
    expect(checkMarketplaceFiles([])).toEqual([
      "marketplace.json is missing or is not JSON",
    ]);
    expect(
      checkMarketplaceFiles([
        { path: ".claude-plugin/marketplace.json", content: "{" },
      ]),
    ).toEqual(["marketplace.json is missing or is not JSON"]);
  });

  it("reports a wrong name and an empty or absent plugin list", () => {
    expect(
      checkMarketplaceFiles([
        { path: ".claude-plugin/marketplace.json", content: '{"name":"x"}' },
      ]),
    ).toEqual([
      `marketplace name is not ${MARKETPLACE_NAME}`,
      "marketplace lists no plugins",
    ]);
  });

  it("reports plugins whose files do not match their listing", () => {
    expect(checkMarketplaceFiles(without("agents/review-agent.md"))).toEqual([
      "review-agent: no agent or command file",
    ]);
    expect(
      checkMarketplaceFiles(without("review-agent/.claude-plugin/plugin.json")),
    ).toEqual(["review-agent: plugin.json is missing or is not JSON"]);
    expect(
      checkMarketplaceFiles(
        build().map((file) =>
          file.path === "plugins/ship-it/.claude-plugin/plugin.json"
            ? { ...file, content: '{"name":"other"}' }
            : file,
        ),
      ),
    ).toEqual(["ship-it: plugin.json names other"]);
  });

  it("reports bad names, duplicates, foreign sources and stray plugin files", () => {
    expect(
      checkMarketplaceFiles(
        withMarketplace((value) => {
          value.plugins[0].name = "Bad Name";
        }),
      ),
    ).toEqual([
      'plugin name "Bad Name" is not kebab-case',
      "plugins/review-agent/.claude-plugin/plugin.json: belongs to no listed plugin",
      "plugins/review-agent/agents/review-agent.md: belongs to no listed plugin",
    ]);
    expect(
      checkMarketplaceFiles(
        withMarketplace((value) => {
          value.plugins.push(value.plugins[0]);
          value.plugins[1].source = "./elsewhere";
        }),
      ),
    ).toEqual([
      "ship-it: source is not ./plugins/ship-it",
      "review-agent: listed twice",
    ]);
    expect(
      checkMarketplaceFiles(
        withMarketplace((value) => {
          value.plugins = [{}];
        }),
      ).at(0),
    ).toBe('plugin name "" is not kebab-case');
  });
});
