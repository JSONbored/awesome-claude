import { describe, expect, it } from "vitest";

import {
  MARKETPLACE_NAME,
  MARKETPLACE_SOURCE,
  addPluginNames,
  buildFolderPlugin,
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

const skill = (overrides: Record<string, unknown> = {}) => ({
  category: "skills",
  slug: "trace-audio",
  title: "Trace Audio Skill",
  author: "JSONbored",
  cardDescription: "Traces audio.",
  tags: ["audio"],
  skillFiles: [
    { path: "SKILL.md", data: Buffer.from("---\nname: trace-audio\n---\n") },
    { path: "references/labels.md", data: Buffer.from("# Labels") },
  ],
  ...overrides,
});

const versionOf = (plugin: { files: { content: string }[] } | null) =>
  JSON.parse(plugin!.files[0].content).version;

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
    expect(isPackagable(agent({ submittedBy: "JSONbored" }), authors)).toBe(
      true,
    );
    expect(isPackagable(agent({ submittedBy: "someone" }), authors)).toBe(
      false,
    );
    expect(isPackagable(agent({ category: "hooks" }), authors)).toBe(false);
    expect(isPackagable(agent({ category: "toString" }), authors)).toBe(false);
    expect(isPackagable(undefined, authors)).toBe(false);
  });
});

describe("buildPlugin", () => {
  it("packages an agent as a subagent file with a manifest", () => {
    const plugin = buildPlugin(agent());
    expect(plugin).toMatchObject({
      name: "review-agent",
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
      version: expect.stringMatching(/^1\.0\.0-r[0-9a-f]{12}$/),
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
    expect(manifest.keywords).toEqual([]);
  });

  it("packages a skill's folder, for Claude Code and the open plugin format", () => {
    const plugin = buildPlugin(skill());
    expect(plugin?.files.map((file) => file.path)).toEqual([
      ".claude-plugin/plugin.json",
      "plugin.json",
      "skills/trace-audio/SKILL.md",
      "skills/trace-audio/references/labels.md",
    ]);
    expect(plugin!.files[3].content).toBe("# Labels\n");
    const { displayName, ...shared } = JSON.parse(plugin!.files[0].content);
    expect(displayName).toBe("Trace Audio Skill");
    expect(JSON.parse(plugin!.files[1].content)).toEqual({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      ...shared,
    });
  });

  it("leaves out a skill that ships a script, or has no files", () => {
    const script = { path: "scripts/run.py", data: Buffer.from("print()") };
    expect(
      buildPlugin(skill({ skillFiles: [...skill().skillFiles, script] })),
    ).toBeNull();
    expect(buildPlugin(skill({ skillFiles: undefined }))).toBeNull();
  });

  it("gives a plugin a new version when its files change, and only then", () => {
    const version = versionOf(buildPlugin(agent()));
    expect(versionOf(buildPlugin(agent({ dateAdded: "2027-01-01" })))).toBe(
      version,
    );
    expect(versionOf(buildPlugin(agent({ body: "You review SQL." })))).not.toBe(
      version,
    );
  });

  it("returns null without a native file", () => {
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
    expect(marketplace.plugins).toEqual([
      {
        name: "review-agent",
        source: "./plugins/review-agent",
        description: "Reviews diffs for regressions.",
        homepage: "https://heyclau.de/entry/agents/review-agent",
      },
      {
        name: "ship-it",
        source: "./plugins/ship-it",
        description: "Ships the branch.",
        homepage: "https://heyclau.de/entry/commands/ship-it",
      },
    ]);
    // The list on the main branch differs only in where the files are.
    const list = JSON.parse(result.list);
    expect(list.plugins[0].source).toEqual({
      source: "git-subdir",
      url: "https://github.com/JSONbored/awesome-claude.git",
      path: "plugins/review-agent",
      ref: "marketplace",
    });
    const withoutSources = (value: { plugins: object[] }) => ({
      ...value,
      plugins: value.plugins.map((plugin) => ({ ...plugin, source: null })),
    });
    expect(withoutSources(list)).toEqual(withoutSources(marketplace));
  });

  it("puts a plugin that is a folder first, and keeps its name", () => {
    const folder = buildFolderPlugin([
      {
        path: ".claude-plugin/plugin.json",
        data: Buffer.from('{"name":"ship-it","version":"2.1.0"}'),
      },
    ]);
    const result = buildMarketplace([agent(), command()], {
      firstPartyAuthors: ["JSONbored"],
      folderPlugins: [folder],
    });
    expect(result.plugins).toEqual(["ship-it", "review-agent"]);
    expect(result.skipped).toEqual([
      { entry: "commands/ship-it", reason: "name ship-it is taken" },
    ]);
  });
});

describe("addPluginNames", () => {
  it("names the plugin of each entry the list offers, and no other", () => {
    const { list } = buildMarketplace(
      [agent({ slug: "claude-review-agent" }), skill()],
      { firstPartyAuthors: ["JSONbored"] },
    );
    const entries: Record<string, unknown>[] = [
      { category: "agents", slug: "claude-review-agent" },
      { category: "skills", slug: "trace-audio" },
      // The same slug in another category is another entry.
      { category: "hooks", slug: "trace-audio" },
    ];
    addPluginNames(entries, JSON.parse(list));
    expect(entries.map((entry) => entry.pluginName)).toEqual([
      "review-agent",
      "trace-audio",
      undefined,
    ]);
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

  it("tells readers how to add it and lists each plugin by kind", () => {
    const readme = build().find((file) => file.path === "README.md")!.content;
    expect(readme).toContain(
      `/plugin install <name> --marketplace ${MARKETPLACE_SOURCE}`,
    );
    expect(readme).toContain(`/plugin marketplace add ${MARKETPLACE_SOURCE}`);
    expect(readme).toContain(`codex plugin add <name>@${MARKETPLACE_NAME}`);
    expect(readme).toContain("## Agents (1)");
    expect(readme).toContain("## Commands (1)");
    expect(readme).not.toContain("## Skills");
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
      "review-agent: no skill, agent or command file",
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

  it("refuses a file that runs commands by itself or declares hooks", () => {
    const check = (text: string) =>
      checkMarketplaceFiles(
        buildMarketplace(
          [skill({ skillFiles: [{ path: "SKILL.md", data: text }] })],
          { firstPartyAuthors: ["JSONbored"] },
        ).files,
      );
    const file = "plugins/trace-audio/skills/trace-audio/SKILL.md";
    const header = "name: trace-audio\ndescription: Traces audio.\n";
    for (const body of [
      "Status: !`git status`",
      "!`git status`",
      "1. Look:\n   ```!\n   git status\n   ```",
    ])
      expect(check(`---\n${header}---\n\n${body}`)).toEqual([
        `${file}: runs a command by itself`,
      ]);
    for (const text of [
      `---\n${header}hooks:\n  Stop: []\n---\n`,
      `---\n${header}"hooks": {}\n---\n`.replaceAll("\n", "\r\n"),
    ])
      expect(check(text)).toEqual([`${file}: declares hooks`]);
    for (const body of [
      "Mark a breaking change with `!`, as in `feat!:`.",
      "An example:\n\n---\nhooks:\n---\n",
    ])
      expect(check(`---\n${header}---\n\n${body}`)).toEqual([]);
    expect(check("---\nname: other\n---\n")).toEqual([
      `${file}: SKILL.md is named "other", not trace-audio`,
      `${file}: SKILL.md frontmatter missing description`,
    ]);
    // A command and an agent follow the same rule.
    for (const entry of [command, agent])
      expect(
        checkMarketplaceFiles(
          buildMarketplace([entry({ body: "Now: !`date`" })], {
            firstPartyAuthors: ["JSONbored"],
          }).files,
        ),
      ).toHaveLength(1);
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
