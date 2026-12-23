import { describe, expect, it } from "vitest";

import {
  INSTALL_PLAN_CATEGORIES,
  INSTALL_PLAN_CLIENTS,
  buildInstallPlan,
  installPlanClients,
} from "../packages/registry/src/install-plan-lib.js";

const agent = (overrides: Record<string, unknown> = {}) => ({
  category: "agents",
  slug: "review-agent",
  title: "Review Agent",
  description: "Reviews diffs.",
  body: "You review diffs.",
  prerequisites: ["Claude Code", " "],
  safetyNotes: ["Reads the working tree."],
  privacyNotes: ["Sends diffs to the model."],
  ...overrides,
});

const rule = (overrides: Record<string, unknown> = {}) => ({
  category: "rules",
  slug: "no-secrets",
  title: "No Secrets",
  description: "Keeps secrets out of output.",
  copySnippet: "Never print a secret.",
  body: "## About\n\nA page about the rule.",
  ...overrides,
});

const command = (overrides: Record<string, unknown> = {}) => ({
  category: "commands",
  slug: "ship-it",
  title: "Ship It",
  description: "Ships the branch.",
  commandSyntax: "/ship-it [target]",
  installCommand: "/ship-it",
  body: "Ship the current branch.",
  ...overrides,
});

const mcp = (servers: unknown, overrides: Record<string, unknown> = {}) => ({
  category: "mcp",
  slug: "docs-server",
  title: "Docs Server",
  configSnippet: JSON.stringify({ mcpServers: servers }),
  ...overrides,
});

describe("buildInstallPlan", () => {
  it("lists the clients and categories it knows", () => {
    expect(INSTALL_PLAN_CLIENTS).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "windsurf",
      "gemini",
    ]);
    expect(INSTALL_PLAN_CATEGORIES).toEqual([
      "agents",
      "commands",
      "rules",
      "mcp",
      "hooks",
      "statuslines",
    ]);
  });

  it("writes an agent as a Claude Code subagent file with its notes", () => {
    const plan = buildInstallPlan(agent());
    expect(plan).toMatchObject({
      schemaVersion: 1,
      entry: "agents/review-agent",
      title: "Review Agent",
      client: "claude-code",
      url: "https://heyclau.de/entry/agents/review-agent",
      supported: true,
    });
    expect(plan.steps).toEqual([
      {
        action: "write",
        path: ".claude/agents/review-agent.md",
        globalPath: ".claude/agents/review-agent.md",
        content:
          '---\nname: review-agent\ndescription: "Reviews diffs."\n---\n\nYou review diffs.\n',
      },
    ]);
    expect(plan.notes).toEqual([
      { kind: "prerequisite", text: "Claude Code" },
      { kind: "safety", text: "Reads the working tree." },
      { kind: "privacy", text: "Sends diffs to the model." },
    ]);
  });

  it("writes an agent as a Codex custom agent file", () => {
    const [step] = buildInstallPlan(agent(), "codex").steps;
    expect(step.path).toBe(".codex/agents/review-agent.toml");
    expect(step.globalPath).toBe(".codex/agents/review-agent.toml");
    expect(step.content).toContain('name = "review_agent"');
    expect(step.content.endsWith("\n")).toBe(true);
  });

  it("has no agent plan for harnesses without agent files or without a prompt", () => {
    expect(buildInstallPlan(agent(), "cursor")).toMatchObject({
      supported: false,
      steps: [],
      notes: [],
      reason:
        "This entry has no file cursor loads. Follow the steps on the entry page.",
    });
    expect(buildInstallPlan(agent({ body: "" })).supported).toBe(false);
    expect(buildInstallPlan(agent({ body: "" }), "codex").supported).toBe(
      false,
    );
  });

  it("writes a command file for Claude Code only", () => {
    const plan = buildInstallPlan(command());
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({
      action: "write",
      path: ".claude/commands/ship-it.md",
      globalPath: ".claude/commands/ship-it.md",
    });
    expect(plan.steps[0].content).toContain("Ship the current branch.");
    expect(buildInstallPlan(command(), "codex").supported).toBe(false);
    expect(buildInstallPlan(command({ installable: false })).supported).toBe(
      false,
    );
  });

  it("refuses a command whose name is not a plain file name", () => {
    expect(
      buildInstallPlan(command({ commandSyntax: "", slug: "ship-it" })).steps,
    ).toEqual([]);
    expect(
      buildInstallPlan(
        command({
          body: "The file `.claude/commands/ship-it.md`:\n\n```markdown\nShip it.\n```",
        }),
      ).steps[0].path,
    ).toBe(".claude/commands/ship-it.md");
  });

  it("places a rule where each harness reads rules", () => {
    expect(buildInstallPlan(rule()).steps).toEqual([
      {
        action: "write",
        path: ".claude/rules/no-secrets.md",
        globalPath: ".claude/rules/no-secrets.md",
        content: "Never print a secret.\n",
      },
    ]);
    const cursor = buildInstallPlan(rule(), "cursor").steps[0];
    expect(cursor.path).toBe(".cursor/rules/no-secrets.mdc");
    expect(cursor.globalPath).toBeUndefined();
    expect(cursor.content).toContain("alwaysApply: true");
    const windsurf = buildInstallPlan(rule(), "windsurf").steps[0];
    expect(windsurf.path).toBe(".devin/rules/no-secrets.md");
    expect(windsurf.content).toContain("trigger: always_on");
    expect(buildInstallPlan(rule(), "codex").steps).toEqual([
      {
        action: "append",
        path: "AGENTS.md",
        globalPath: ".codex/AGENTS.md",
        content: "Never print a secret.\n",
      },
    ]);
    expect(buildInstallPlan(rule(), "gemini").supported).toBe(false);
  });

  it("has no rule plan without rule text, and none for other harnesses when the rule carries frontmatter", () => {
    expect(
      buildInstallPlan(rule({ copySnippet: "", body: "", description: "" }))
        .supported,
    ).toBe(false);
    const own = rule({ copySnippet: "---\nglobs: '*.ts'\n---\nUse strict." });
    expect(buildInstallPlan(own).supported).toBe(true);
    expect(buildInstallPlan(own, "cursor").supported).toBe(false);
  });

  it("merges MCP servers into a project .mcp.json, naming remote transports", () => {
    const plan = buildInstallPlan(
      mcp({
        files: {
          command: "npx",
          args: ["-y", "files-mcp"],
          env: { ROOT: "/srv" },
        },
        bare: { command: "bare-mcp" },
        docs: { url: "https://example.com/mcp", headers: { "X-Team": "core" } },
        legacy: { type: "sse", url: "https://example.com/sse" },
      }),
    );
    expect(plan.steps).toEqual([
      {
        action: "merge-json",
        path: ".mcp.json",
        key: "mcpServers",
        value: {
          files: {
            command: "npx",
            args: ["-y", "files-mcp"],
            env: { ROOT: "/srv" },
          },
          bare: { command: "bare-mcp" },
          docs: {
            type: "http",
            url: "https://example.com/mcp",
            headers: { "X-Team": "core" },
          },
          legacy: { type: "sse", url: "https://example.com/sse" },
        },
      },
    ]);
  });

  it("translates MCP servers for Cursor, Gemini CLI and Codex", () => {
    const entry = mcp({
      docs: { type: "http", url: "https://example.com/mcp" },
    });
    expect(buildInstallPlan(entry, "cursor").steps).toEqual([
      {
        action: "merge-json",
        path: ".cursor/mcp.json",
        globalPath: ".cursor/mcp.json",
        key: "mcpServers",
        value: { docs: { url: "https://example.com/mcp" } },
      },
    ]);
    expect(buildInstallPlan(entry, "gemini").steps).toEqual([
      {
        action: "merge-json",
        path: ".gemini/settings.json",
        globalPath: ".gemini/settings.json",
        key: "mcpServers",
        value: { docs: { httpUrl: "https://example.com/mcp" } },
      },
    ]);
    const codex = buildInstallPlan(entry, "codex").steps[0];
    expect(codex).toMatchObject({
      action: "append",
      path: ".codex/config.toml",
      globalPath: ".codex/config.toml",
    });
    expect(codex.content).toContain("[mcp_servers.docs]");
    // Its file is elsewhere on Windows, so the plan only says where it goes.
    expect(buildInstallPlan(entry, "windsurf")).toMatchObject({
      supported: false,
      reason: expect.stringMatching(/by hand.*devin\/mcp_config\.json/),
    });
  });

  it("has no MCP plan without a parsable config or when a harness cannot express it", () => {
    expect(
      buildInstallPlan(mcp({}, { configSnippet: "not json" })).supported,
    ).toBe(false);
    const defaults = mcp({
      docs: { command: "docs-mcp", env: { TOKEN: "${TOKEN:-none}" } },
    });
    expect(buildInstallPlan(defaults).supported).toBe(true);
    expect(buildInstallPlan(defaults, "cursor").supported).toBe(false);
    expect(buildInstallPlan(defaults, "codex").supported).toBe(false);
  });

  it("keeps the settings that only Claude Code has in its own file", () => {
    const servers = {
      docs: {
        type: "http",
        url: "https://example.com/mcp",
        oauth: { clientId: "docs" },
      },
      local: { command: "docs-mcp", args: ["a"], timeout: 60000 },
    };
    expect(buildInstallPlan(mcp(servers)).steps[0]).toMatchObject({
      value: servers,
    });
    // Another app would not get them.
    for (const client of ["codex", "cursor", "gemini"])
      expect(buildInstallPlan(mcp(servers), client).supported).toBe(false);
  });

  it.each([
    [
      "skills",
      "skill",
      "npx skills add owner/repo --skill lint",
      "This entry has no install for codex here. Follow the steps on the entry page.",
    ],
    [
      "plugins",
      "plugin",
      "claude plugin install lint --marketplace owner/repo",
      "This is a plugin for Claude Code. It does not install in codex.",
    ],
  ])(
    "names the command of %s, which have no steps",
    (category, kind, installCommand, elsewhere) => {
      const skill = {
        category,
        slug: "lint",
        installCommand,
        safetyNotes: ["Runs a linter."],
      };
      expect(buildInstallPlan(skill, "codex")).toMatchObject({
        supported: false,
        reason: `This ${kind} installs with its own command: ${installCommand}`,
        installCommand,
        steps: [],
        notes: [{ kind: "safety", text: "Runs a linter." }],
      });
      // forInstallPlatform empties a command that serves another client.
      const other = buildInstallPlan({ ...skill, installCommand: "" }, "codex");
      expect(other.reason).toBe(elsewhere);
      expect(other).not.toHaveProperty("installCommand");
    },
  );

  it("explains categories, clients and entries it cannot plan", () => {
    for (const category of ["skills", "guides"])
      expect(buildInstallPlan({ category, slug: "lint" })).toMatchObject({
        supported: false,
        reason:
          "This entry has no install for claude-code here. Follow the steps on the entry page.",
        notes: [],
      });
    expect(buildInstallPlan({ category: "hooks", slug: "lint" })).toMatchObject(
      {
        supported: false,
        reason:
          "This entry has no file claude-code loads. Follow the steps on the entry page.",
      },
    );
    expect(buildInstallPlan(agent(), "emacs").reason).toBe(
      "Unknown client. Use one of: claude-code, codex, cursor, windsurf, gemini.",
    );
    expect(buildInstallPlan(agent({ slug: "../x" })).reason).toBe(
      "The entry has no usable category and slug.",
    );
    expect(buildInstallPlan(undefined)).toMatchObject({
      supported: false,
      entry: "/",
      title: "",
    });
  });
});

describe("installPlanClients", () => {
  it("lists the clients an entry can be installed for", () => {
    expect(installPlanClients(agent())).toEqual(["claude-code", "codex"]);
    expect(installPlanClients(rule())).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "windsurf",
    ]);
    expect(installPlanClients({ category: "hooks", slug: "lint" })).toEqual([]);
  });
});

describe("hook and statusline plans", () => {
  const hook = (overrides = {}) => ({
    category: "hooks",
    slug: "lint",
    title: "Lint",
    scriptBody: "#!/usr/bin/env bash\necho lint",
    configSnippet: JSON.stringify({
      hooks: {
        PostToolUse: [
          {
            matcher: "Edit|Write",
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
    ...overrides,
  });
  const statusline = (overrides = {}) => ({
    category: "statuslines",
    slug: "git-line",
    title: "Git line",
    scriptBody: "#!/usr/bin/env bash\necho main",
    configSnippet: JSON.stringify({
      statusLine: {
        type: "command",
        command: "$CLAUDE_PROJECT_DIR/.claude/statuslines/git-line.sh",
      },
    }),
    ...overrides,
  });

  it("writes the script as executable and registers the hook, marked as running code", () => {
    const plan = buildInstallPlan(hook());
    expect(plan.supported).toBe(true);
    expect(plan.runsCode).toBe(true);
    expect(plan.steps).toEqual([
      {
        action: "write",
        path: ".claude/hooks/lint.sh",
        content: "#!/usr/bin/env bash\necho lint\n",
        executable: true,
      },
      {
        action: "merge-hooks",
        path: ".claude/settings.json",
        value: JSON.parse(hook().configSnippet).hooks,
      },
    ]);
  });

  it("registers a statusline through the settings file", () => {
    const plan = buildInstallPlan(statusline());
    expect(plan.runsCode).toBe(true);
    expect(plan.steps[0]).toMatchObject({
      path: ".claude/statuslines/git-line.sh",
      executable: true,
    });
    expect(plan.steps[1]).toEqual({
      action: "merge-json",
      path: ".claude/settings.json",
      key: "statusLine",
      value: {
        type: "command",
        command: "$CLAUDE_PROJECT_DIR/.claude/statuslines/git-line.sh",
      },
    });
  });

  it("does not mark file-only plans as running code", () => {
    expect(buildInstallPlan(agent()).runsCode).toBeUndefined();
  });

  it("has no plan for other clients or for entries that are not one script plus settings", () => {
    const unsupported = (entry: Record<string, unknown>, client?: string) =>
      expect(buildInstallPlan(entry, client).supported).toBe(false);
    unsupported(hook(), "cursor");
    unsupported(statusline(), "codex");
    unsupported(hook({ scriptBody: "  " }));
    unsupported(hook({ configSnippet: "not json" }));
    unsupported(hook({ configSnippet: "[]" }));
    unsupported(hook({ configSnippet: '{"hooks":{}}' }));
    unsupported(hook({ configSnippet: '{"hooks":{"Stop":{}}}' }));
    unsupported(
      hook({
        configSnippet:
          '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo hi"}]}]}}',
      }),
    );
    unsupported(
      hook({
        configSnippet:
          '{"hooks":{"Stop":[{"hooks":[{"command":".claude/hooks/a.sh"},{"command":".claude/hooks/b.sh"}]}]}}',
      }),
    );
    unsupported(
      hook({
        configSnippet:
          '{"hooks":{"Stop":[{"hooks":[{"command":".claude/statuslines/a.sh"}]}]}}',
      }),
    );
    unsupported(statusline({ configSnippet: '{"statusLine":"x"}' }));
    unsupported(
      statusline({
        configSnippet:
          '{"other":{"command":".claude/statuslines/git-line.sh"}}',
      }),
    );
  });
});
