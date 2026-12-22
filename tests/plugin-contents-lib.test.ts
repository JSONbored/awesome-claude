import { describe, expect, it } from "vitest";

import {
  contentsList,
  differences,
  inventoryOf,
  pluginOf,
  readPlugin,
  sourceOf,
  withContents,
} from "../scripts/lib/plugin-contents.mjs";

const files = (all: Record<string, unknown>) => {
  const text = (value: unknown) =>
    typeof value === "string" ? value : JSON.stringify(value);
  return {
    tree: async (repo: string, ref: string) => ({
      repo,
      paths: Object.keys(all).flatMap((key) =>
        key.startsWith(`${repo}@${ref}:`)
          ? [key.slice(repo.length + ref.length + 2)]
          : [],
      ),
    }),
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
    [
      "./.github/plugins/lint",
      { repo: "acme/all", folder: ".github/plugins/lint", ref: "HEAD" },
    ],
    ["./plugins/lint) www.example.com", null],
    [
      { source: "git-subdir", url: "acme/lint", path: "claude" },
      { repo: "acme/lint", folder: "claude", ref: "HEAD" },
    ],
    // Claude Code takes the whole repository here, whatever the path says.
    [
      {
        source: "url",
        url: "https://github.com/acme/lint.git",
        path: "claude",
      },
      { repo: "acme/lint", folder: "", ref: "HEAD" },
    ],
    [{ source: "url", url: "https://gitlab.com/acme/lint.git" }, null],
    [{ source: "command", command: "make" }, null],
  ])("finds the files of %j", (source, expected) => {
    expect(sourceOf({ source }, "acme/all")).toEqual(expected);
  });

  it("looks for a bare name in the folder that the marketplace names", () => {
    expect(sourceOf({ source: "lint" }, "acme/all", "./plugins")).toEqual({
      repo: "acme/all",
      folder: "plugins/lint",
      ref: "HEAD",
    });
  });
});

describe("readPlugin", () => {
  const market = "acme/all@HEAD:.claude-plugin/marketplace.json";

  const none = {
    skills: [],
    commands: [],
    commandsInFolders: 0,
    agents: [],
    workflows: [],
    hooks: [],
    mods: [],
    monitors: [],
    programs: [],
    mcpServers: [],
    languageServers: [],
    lockfiles: [],
  };

  it("reads the parts from the usual places", async () => {
    const github = files({
      [market]: { plugins: [{ name: "lint", source: "./plugins/lint" }] },
      "acme/all@HEAD:plugins/lint/skills/lint/SKILL.md": "",
      "acme/all@HEAD:plugins/lint/skills/lint/notes.md": "",
      "acme/all@HEAD:plugins/lint/skills/lint/copy/SKILL.md": "",
      "acme/all@HEAD:plugins/lint/commands/run.md": "",
      "acme/all@HEAD:plugins/lint/commands/db/migrate.md": "",
      "acme/all@HEAD:plugins/lint/commands/README.md": "",
      "acme/all@HEAD:plugins/lint/agents/fixer.md": "",
      "acme/all@HEAD:plugins/lint/workflows/scan.js": "",
      "acme/all@HEAD:plugins/lint/bin/lint": "",
      "acme/all@HEAD:plugins/lint/bin/lib/rules": "",
      "acme/all@HEAD:plugins/lint/hooks/hooks.json": {
        modules: ["./live/register.js"],
        hooks: { Stop: [], PostToolUse: [] },
      },
      "acme/all@HEAD:plugins/lint/monitors/monitors.json": [{ name: "watch" }],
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
      commands: ["db:migrate", "run"],
      commandsInFolders: 2,
      agents: ["fixer"],
      workflows: ["scan"],
      hooks: ["PostToolUse", "Stop"],
      mods: ["live/register.js"],
      monitors: ["watch"],
      programs: ["lint"],
      mcpServers: ["https://lint.example/mcp", "node <plugin>/server.js"],
      languageServers: ["gopls"],
      lockfiles: [],
    });
  });

  const pack = (
    manifest: object | null,
    entry: object = {},
    all: Record<string, unknown> = {},
  ) =>
    readPlugin(
      { name: "pack", marketplace: "acme/all" },
      files({
        [market]: {
          plugins: [
            {
              name: "pack",
              source: { source: "github", repo: "acme/pack" },
              ...entry,
            },
          ],
        },
        "acme/pack@HEAD:README.md": "",
        ...(manifest && {
          "acme/pack@HEAD:.claude-plugin/plugin.json": manifest,
        }),
        ...Object.fromEntries(
          Object.entries(all).map(([file, text]) => [
            `acme/pack@HEAD:${file}`,
            text,
          ]),
        ),
      }),
    );

  it("adds to the usual places or replaces them, as Claude Code does", async () => {
    const contents = await pack(
      {
        skills: ["./more/", "./one"],
        commands: "./tasks/go.md",
        agents: ["./people/ann.md"],
        hooks: ["./events.json", { Stop: [] }],
        mcpServers: [
          "./servers.json",
          { web: { url: "https://new.example/mcp" } },
          "./files.mcpb",
        ],
        experimental: { monitors: [{ name: "deploys" }] },
      },
      {},
      {
        "skills/usual/SKILL.md": "",
        "more/extra/SKILL.md": "",
        "one/SKILL.md": "",
        "one/deeper/SKILL.md": "",
        "commands/ignored.md": "",
        "tasks/go.md": "",
        "agents/ignored.md": "",
        "people/ann.md": "",
        "hooks/hooks.json": { hooks: { SessionStart: [] } },
        "events.json": { hooks: { PreToolUse: [] } },
        ".mcp.json": { web: { url: "https://old.example/mcp" } },
        "servers.json": {
          mcpServers: { run: { command: "npx", args: ["-y", "pack@1.2.3"] } },
        },
      },
    );
    expect(contents).toEqual({
      ...none,
      repo: "acme/pack",
      folder: "",
      skills: ["extra", "one", "usual"],
      commands: ["go"],
      commandsInFolders: 0,
      agents: ["ann"],
      hooks: ["PreToolUse", "SessionStart", "Stop"],
      monitors: ["deploys"],
      mcpServers: ["https://new.example/mcp", "npx -y pack", "./files.mcpb"],
    });
  });

  it("takes the entry for the manifest when there is none", async () => {
    const entry = {
      skills: ["./docs/pdf"],
      commands: { status: { content: "Say how it goes." } },
      hooks: { SessionStart: [], "<script>": [] },
      mcpServers: { a: { url: "https://a.example`x" } },
    };
    const all = {
      "docs/pdf/SKILL.md": "",
      "skills/[bad](x)/SKILL.md": "",
    };
    expect(await pack(null, entry, all)).toMatchObject({
      skills: ["pdf"],
      commands: ["status"],
      commandsInFolders: 0,
      hooks: ["SessionStart"],
      mcpServers: ["https://a.examplex"],
    });
    // Next to a plugin.json it only adds some of its parts.
    expect(await pack({ name: "pack" }, entry, all)).toMatchObject({
      skills: ["pdf"],
      commands: ["status"],
      hooks: ["SessionStart"],
      mcpServers: [],
    });
  });

  it("uses the name that a skill or an agent gives itself", async () => {
    const front = (name: string) =>
      `---\ndescription: "name: no"\nname: ${name}\n---\n\nname: no\n`;
    expect(
      await pack(
        {},
        {},
        {
          "skills/rules/SKILL.md": front("writing-rules"),
          "skills/plain/SKILL.md": "# Plain\n",
          "agents/research/ann.md": front('"Company Researcher"'),
          "agents/odd.md": front("[x](https://x.example)"),
          "commands/run.md": front("other"),
        },
      ),
    ).toMatchObject({
      skills: ["plain", "writing-rules"],
      agents: ["research:Company Researcher"],
      commands: ["run"],
    });
  });

  it("reads one skill at the root when there is no other place for skills", async () => {
    const all = { "SKILL.md": "", "docs/SKILL.md": "" };
    expect(await pack({}, {}, all)).toMatchObject({ skills: ["pack"] });
    expect(
      await pack({}, {}, { ...all, "skills/more/SKILL.md": "" }),
    ).toMatchObject({ skills: ["more"] });
    expect(
      await pack({ skills: "." }, {}, { "docs/SKILL.md": "" }),
    ).toMatchObject({ skills: ["docs"] });
  });

  it("names the lockfile whose packages Claude Code installs", async () => {
    const all = { "package-lock.json": {}, "bun.lock": "" };
    expect(await pack({}, {}, all)).toMatchObject({ lockfiles: [] });
    expect(await pack({}, {}, { ...all, "package.json": {} })).toMatchObject({
      lockfiles: ["bun.lock"],
    });
  });

  it("lists only the named skills of a plugin that is the whole marketplace", async () => {
    const github = files({
      [market]: {
        plugins: [{ name: "docs", source: "./", skills: ["./skills/pdf"] }],
      },
      "acme/all@HEAD:skills/pdf/SKILL.md": "",
      "acme/all@HEAD:skills/art/SKILL.md": "",
    });
    expect(
      await readPlugin({ name: "docs", marketplace: "acme/all" }, github),
    ).toMatchObject({ skills: ["pdf"] });
  });

  it("leaves out the version of a server", async () => {
    const servers = [
      "npx -y @acme/pack@1.2.3 --flag",
      "npx -y pack@latest",
      "uvx pack==0.4.1",
      "uvx --from git+https://github.com/acme/pack@0a1b2c3d#subdirectory=x pack",
    ];
    const { mcpServers } = await pack({
      mcpServers: Object.fromEntries(
        servers.map((command, index) => [`s${index}`, { command }]),
      ),
    });
    expect(mcpServers).toEqual([
      "npx -y @acme/pack --flag",
      "npx -y pack@latest",
      "uvx pack",
      "uvx --from git+https://github.com/acme/pack#subdirectory=x pack",
    ]);
  });

  it("names the repository as it is called today", async () => {
    const source = { source: "github", repo: "acme/old" };
    const github = files({
      [market]: { plugins: [{ name: "lint", source }] },
      "acme/new@HEAD:skills/lint/SKILL.md": "---\nname: style\n---\n",
    });
    const moved = {
      ...github,
      tree: (_: string, ref: string) => github.tree("acme/new", ref),
    };
    expect(
      await readPlugin({ name: "lint", marketplace: "acme/all" }, moved),
    ).toMatchObject({ repo: "acme/new", skills: ["style"] });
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
    commandsInFolders: 0,
    agents: [],
    workflows: [],
    hooks: ["Stop"],
    mods: [],
    monitors: [],
    programs: [],
    mcpServers: [],
    languageServers: [],
    lockfiles: [],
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

  it("notices a part that is gone, also the first or the last one", () => {
    for (const gone of [{ skills: [] }, { hooks: [] }]) {
      const updated = withContents(
        filled,
        { ...contents, ...gone },
        "8 May 2026",
      );
      expect(updated).toContain("on 8 May 2026.");
      expect(updated.match(/^- \*\*/gm)).toHaveLength(1);
    }
  });

  const cost = (page: string) => /^The names and .*$/m.exec(page)?.[0];
  const priced = withContents(page, contents, "1 May 2026", 590);

  it("says what the parts cost in every session", () => {
    const said = (tokens: number) =>
      cost(withContents(page, contents, "1 May 2026", tokens));
    expect(cost(priced)).toBe(
      "The names and descriptions of its skills take about 590 tokens in every session, by Claude Code's own estimate. Its hooks can add more.",
    );
    expect(said(549)).toContain("take about 550 tokens");
    expect(said(101)).toContain("take about 100 tokens");
    expect(said(42)).toContain("take fewer than 100 tokens");
    expect(said(0)).toBeUndefined();
    expect(cost(filled)).toBeUndefined();
  });

  it("says that Claude Code limits a long list of skills", () => {
    expect(cost(withContents(page, contents, "1 May 2026", 21_589))).toBe(
      "The names and descriptions of its skills take up to about 22,000 tokens in every session, by Claude Code's own estimate. Its hooks can add more. Claude Code keeps 1% of the context window for the list of all skills. Beyond that, it drops the descriptions of the skills that you use least.",
    );
    // The number on the page decides, so that the next run agrees.
    const near = withContents(page, contents, "1 May 2026", 1_960);
    expect(near).toContain("up to about 2,000");
    expect(withContents(near, contents, "8 May 2026")).toBe(near);
    // It does not limit agents.
    const agents = ["a", "b", "c"];
    expect(
      withContents(page, { ...contents, agents }, "1 May 2026", 2_500),
    ).toContain("take about 2,500 tokens");
  });

  it("names the parts that count, and those that do not", () => {
    const said = (parts: object) =>
      cost(withContents(page, { ...contents, ...parts }, "1 May 2026", 200));
    const commands = { commands: ["run"], commandsInFolders: 1 };
    expect(
      said({ ...commands, agents: ["fixer"], mcpServers: ["npx -y x"] }),
    ).toMatch(
      /of its skills, commands and agents take .* hooks and servers can/,
    );
    expect(said({ ...commands, commandsInFolders: 0 })).toContain(
      "of its skills take",
    );
    expect(said({ workflows: ["scan"] })).toContain(
      "Its workflows and hooks can add more.",
    );
    expect(said({ skills: [] })).toBeUndefined();
    expect(said({ skills: [], agents: ["fixer"] })).toContain(
      "of its agents take",
    );
    expect(said({ hooks: [] })).not.toContain("add more");
  });

  it("proposes no other cost for a change of up to a tenth", () => {
    const later = (before: string, tokens?: number) =>
      withContents(before, contents, "8 May 2026", tokens);
    for (const tokens of [540, 640, undefined])
      expect(later(priced, tokens)).toBe(priced);
    expect(later(priced, 700)).toContain("about 700 tokens");
    const few = later(filled, 42);
    for (const tokens of [3, 99, 105, undefined])
      expect(later(few, tokens)).toBe(few);
    const much = later(filled, 2_100);
    expect(later(much, 1_950)).toBe(much);
  });

  it("corrects the rest of the sentence, and drops it with the cost", () => {
    const more = { ...contents, mcpServers: ["npx -y x"] };
    for (const tokens of [600, undefined])
      expect(cost(withContents(priced, more, "8 May 2026", tokens))).toMatch(
        /about 590 tokens .* Its hooks and servers can add more\.$/,
      );
    expect(withContents(priced, contents, "1 May 2026", 0)).toBe(filled);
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

describe("Claude Code's own inventory", () => {
  const details = `lint 1.2.0
  Description: Agents (9)  or Always-on: ~1 tok in a text do not count.
  Source: lint@acme

Component inventory
  Skills (3)  lint, types, run
  Agents (1)  fixer
  Hooks (1)  Stop  (harness-only — no model context cost)
  MCP servers (0)
  LSP servers (0)

Projected token cost
  Always-on:   ~5,918 tok   added to every session
`;
  const contents = {
    skills: ["lint", "types"],
    commands: ["run"],
    commandsInFolders: 1,
    agents: ["fixer"],
    hooks: ["Stop"],
    mcpServers: [],
    languageServers: [],
  };

  it("reads the counts and the cost", () => {
    expect(inventoryOf(details)).toEqual({
      skills: 3,
      agents: 1,
      hooks: 1,
      mcpServers: 0,
      languageServers: 0,
      tokens: 5918,
    });
  });

  it("agrees with ours, or says where it does not", () => {
    expect(differences(contents, inventoryOf(details))).toBe("");
    const named = { ...contents, commandsInFolders: 0 };
    expect(differences(named, inventoryOf(details))).toBe(
      "Claude Code finds 3 skills, not 2",
    );
    expect(differences({ ...contents, agents: [] }, inventoryOf(details))).toBe(
      "Claude Code finds 1 agents, not 0",
    );
    // Another format of the answer must not pass for an empty plugin.
    expect(differences(contents, inventoryOf("no inventory"))).toContain(
      "finds NaN skills",
    );
    const other = details.replace("~5,918 tok", "~5.9k tok");
    expect(differences(contents, inventoryOf(other))).toBe(
      "Claude Code names no cost",
    );
  });
});
