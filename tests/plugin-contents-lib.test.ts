import { describe, expect, it } from "vitest";

import {
  contentsList,
  pluginOf,
  readPlugin,
  sourceOf,
  withContents,
} from "../scripts/lib/plugin-contents.mjs";

const files = (all: Record<string, unknown>) => {
  const text = (value: unknown) =>
    typeof value === "string" ? value : JSON.stringify(value);
  return {
    tree: async (repo: string, ref: string) =>
      Object.keys(all).flatMap((key) =>
        key.startsWith(`${repo}@${ref}:`)
          ? [key.slice(repo.length + ref.length + 2)]
          : [],
      ),
    file: async (repo: string, ref: string, path: string) =>
      Object.hasOwn(all, `${repo}@${ref}:${path}`)
        ? text(all[`${repo}@${ref}:${path}`])
        : null,
  };
};

describe("pluginOf", () => {
  it.each([
    [
      "claude plugin install lint@claude-plugins-official",
      { name: "lint", marketplace: "anthropics/claude-plugins-official" },
    ],
    [
      "claude plugin install lint --marketplace acme/plugins",
      { name: "lint", marketplace: "acme/plugins" },
    ],
    [
      "/plugin marketplace add acme/plugins\n/plugin install lint@acme",
      { name: "lint", marketplace: "acme/plugins" },
    ],
    ["claude plugin install lint@acme", null],
    ["npx skills add acme/lint", null],
    [undefined, null],
  ])("reads %j", (command, expected) => {
    expect(pluginOf(command)).toEqual(expected);
  });
});

describe("sourceOf", () => {
  it.each([
    [
      "./plugins/lint",
      { repo: "acme/all", folder: "plugins/lint", ref: "HEAD" },
    ],
    ["./", { repo: "acme/all", folder: "", ref: "HEAD" }],
    [
      { source: "github", repo: "acme/lint", ref: "v1" },
      { repo: "acme/lint", folder: "", ref: "v1" },
    ],
    [
      {
        source: "git-subdir",
        url: "https://github.com/acme/lint.git",
        path: "claude/",
        ref: "main",
        sha: "abc",
      },
      { repo: "acme/lint", folder: "claude", ref: "abc" },
    ],
    [{ source: "url", url: "https://gitlab.com/acme/lint.git" }, null],
    [{ source: "command", command: "make" }, null],
  ])("finds the files of %j", (source, expected) => {
    expect(sourceOf({ source }, "acme/all")).toEqual(expected);
  });
});

describe("readPlugin", () => {
  const market = "acme/all@HEAD:.claude-plugin/marketplace.json";

  it("reads the parts from the usual places", async () => {
    const github = files({
      [market]: { plugins: [{ name: "lint", source: "./plugins/lint" }] },
      "acme/all@HEAD:plugins/lint/skills/lint/SKILL.md": "",
      "acme/all@HEAD:plugins/lint/skills/lint/notes.md": "",
      "acme/all@HEAD:plugins/lint/commands/run.md": "",
      "acme/all@HEAD:plugins/lint/commands/README.md": "",
      "acme/all@HEAD:plugins/lint/agents/fixer.md": "",
      "acme/all@HEAD:plugins/lint/hooks/hooks.json": {
        hooks: { Stop: [], PostToolUse: [] },
      },
      "acme/all@HEAD:plugins/lint/.mcp.json": {
        mcpServers: {
          web: { type: "http", url: "https://lint.example/mcp" },
          own: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/server.js"] },
        },
      },
      "acme/all@HEAD:plugins/lint/.lsp.json": { go: { command: "gopls" } },
      "acme/all@HEAD:plugins/other/skills/other/SKILL.md": "",
    });
    expect(
      await readPlugin({ name: "lint", marketplace: "acme/all" }, github),
    ).toEqual({
      repo: "acme/all",
      folder: "plugins/lint",
      skills: ["lint"],
      commands: ["run"],
      agents: ["fixer"],
      hooks: ["PostToolUse", "Stop"],
      mcpServers: ["https://lint.example/mcp", "node <plugin>/server.js"],
      languageServers: ["gopls"],
    });
  });

  it("follows the manifest, and leaves out names that are no names", async () => {
    const github = files({
      [market]: {
        plugins: [
          {
            name: "pack",
            source: { source: "github", repo: "acme/pack" },
            skills: ["./docs/pdf"],
            hooks: { SessionStart: [], "<script>": [] },
          },
        ],
      },
      "acme/pack@HEAD:.claude-plugin/plugin.json": {
        commands: "./tasks/go.md",
        mcpServers: "./servers.json",
      },
      "acme/pack@HEAD:docs/pdf/SKILL.md": "",
      "acme/pack@HEAD:skills/xlsx/SKILL.md": "",
      "acme/pack@HEAD:skills/[bad](x)/SKILL.md": "",
      "acme/pack@HEAD:tasks/go.md": "",
      "acme/pack@HEAD:servers.json": { a: { url: "https://a.example`x" } },
    });
    expect(
      await readPlugin({ name: "pack", marketplace: "acme/all" }, github),
    ).toMatchObject({
      skills: ["pdf", "xlsx"],
      commands: ["go"],
      agents: [],
      hooks: ["SessionStart"],
      mcpServers: ["https://a.examplex"],
    });
  });

  it("says what is missing", async () => {
    const github = files({
      [market]: {
        plugins: [
          { name: "far", source: { source: "url", url: "https://x.example" } },
          { name: "gone", source: "./gone" },
        ],
      },
    });
    const read = (name: string) =>
      readPlugin({ name, marketplace: "acme/all" }, github);
    await expect(read("none")).rejects.toThrow("acme/all has no plugin none");
    await expect(read("far")).rejects.toThrow("not on GitHub");
    await expect(read("gone")).rejects.toThrow("no files in acme/all");
  });
});

describe("the list on the page", () => {
  const contents = {
    repo: "acme/all",
    folder: "plugins/lint",
    skills: ["lint", "types"],
    commands: [],
    agents: [],
    hooks: ["Stop"],
    mcpServers: [],
    languageServers: [],
  };
  const page = "# Lint\n\n## What is in it\n\n## Remove it\n\nbye\n";
  const filled = `# Lint

## What is in it

- **Skills (2):** \`lint\`, \`types\`
- **Hooks:** \`Stop\`

Read from [its source](https://github.com/acme/all/tree/HEAD/plugins/lint) on 1 May 2026.

## Remove it

bye
`;

  it("goes into its section, and changes only with the parts", () => {
    expect(withContents(page, contents, "1 May 2026")).toBe(filled);
    expect(withContents(filled, contents, "8 May 2026")).toBe(filled);
    const more = { ...contents, hooks: ["Stop", "SessionStart"] };
    const updated = withContents(filled, more, "8 May 2026");
    expect(updated).toContain("**Hooks (2):** `Stop`, `SessionStart`");
    expect(updated).toContain("on 8 May 2026.");
    expect(updated.match(/^## /gm)).toHaveLength(2);
  });

  it("shortens a long list", () => {
    const skills = Array.from({ length: 33 }, (_, index) => `s${index}`);
    expect(contentsList({ ...contents, skills })).toContain(
      "`s29` and 3 more\n",
    );
  });

  it("refuses a page without the section, and a plugin without parts", () => {
    expect(() => withContents("# Lint\n", contents, "x")).toThrow(
      'the page has no "## What is in it"',
    );
    const empty = { ...contents, skills: [], hooks: [] };
    expect(() => withContents(page, empty, "x")).toThrow("has no parts");
  });
});
