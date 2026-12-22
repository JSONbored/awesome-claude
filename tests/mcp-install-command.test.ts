import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  applyStep,
  installHelpText,
  installPlanUrl,
  isInstallPlan,
  parseInstallArgs,
  planRunsCode,
  renderInstallReport,
  resolveStepTarget,
} from "../packages/mcp/src/install-lib.js";
import { runInstall } from "../packages/mcp/src/install.js";

describe("parseInstallArgs", () => {
  it("reads entries, flags and defaults", () => {
    expect(parseInstallArgs(["agents/review-agent"])).toEqual({
      entries: ["agents/review-agent"],
      client: "claude-code",
      write: false,
      global: false,
      force: false,
      allowScripts: false,
      json: false,
      help: false,
      dir: "",
      siteUrl: "https://heyclau.de",
    });
    expect(parseInstallArgs(["a/b", "--allow-scripts"]).allowScripts).toBe(
      true,
    );
    expect(
      parseInstallArgs(
        [
          "mcp:docs,rules/no-secrets,",
          "mcp/docs",
          "--client",
          "cursor",
          "--write",
          "--force",
          "--json",
          "--dir",
          "app",
        ],
        { HEYCLAUDE_SITE_URL: "http://localhost:3000//" },
      ),
    ).toMatchObject({
      entries: ["mcp/docs", "rules/no-secrets"],
      client: "cursor",
      write: true,
      force: true,
      json: true,
      dir: "app",
      siteUrl: "http://localhost:3000",
    });
    expect(parseInstallArgs(["a/b", "--global"]).global).toBe(true);
  });

  it("returns early for help", () => {
    expect(parseInstallArgs(["-h"]).help).toBe(true);
    expect(parseInstallArgs(["--help", "--client", "nope"]).help).toBe(true);
    expect(installHelpText).toContain("heyclaude-mcp install");
  });

  it("rejects what it does not know", () => {
    const bad =
      (argv: string[], env = {}) =>
      () =>
        parseInstallArgs(argv, env);
    expect(bad([])).toThrow("Name at least one entry");
    expect(bad(["--nope"])).toThrow("Unknown option: --nope");
    expect(bad(["../etc/passwd"])).toThrow("Not an entry");
    expect(bad(["a/b", "--client"])).toThrow("--client requires a value.");
    expect(bad(["a/b", "--dir", "--write"])).toThrow("--dir requires a value.");
    expect(bad(["a/b", "--client", "emacs"])).toThrow("Unknown client: emacs");
    expect(bad(["a/b", "--global", "--dir", "x"])).toThrow(
      "--global and --dir cannot be used together.",
    );
    expect(
      bad(Array.from({ length: 26 }, (_, index) => `mcp/server-${index}`)),
    ).toThrow("At most 25 entries per run.");
    expect(bad(["a/b"], { HEYCLAUDE_SITE_URL: "http://example.com" })).toThrow(
      "must use https",
    );
    expect(bad(["a/b"], { HEYCLAUDE_SITE_URL: "not a url" })).toThrow(
      "is not a URL",
    );
  });
});

describe("installPlanUrl", () => {
  it("builds the plan endpoint", () => {
    expect(
      installPlanUrl("https://heyclau.de", "mcp/docs", "claude-code"),
    ).toBe(
      "https://heyclau.de/api/registry/entries/mcp/docs/install?client=claude-code",
    );
  });
});

describe("resolveStepTarget", () => {
  const scope = { global: false, dir: "/work/app", home: "/home/me" };

  it("resolves project and per-user files", () => {
    expect(resolveStepTarget({ path: ".claude/agents/a.md" }, scope)).toEqual({
      target: "/work/app/.claude/agents/a.md",
      relative: ".claude/agents/a.md",
    });
    expect(
      resolveStepTarget(
        { path: "AGENTS.md", globalPath: ".codex/AGENTS.md" },
        { ...scope, global: true },
      ),
    ).toEqual({
      target: "/home/me/.codex/AGENTS.md",
      relative: ".codex/AGENTS.md",
    });
  });

  it("accepts every location a plan uses", () => {
    for (const file of [
      ".claude/commands/ns:ship_it.md",
      ".claude/rules/no-secrets.md",
      ".codex/agents/a.toml",
      ".codex/config.toml",
      ".cursor/rules/a.mdc",
      ".cursor/mcp.json",
      ".devin/rules/a.md",
      ".gemini/settings.json",
      ".mcp.json",
      "AGENTS.md",
    ])
      expect(resolveStepTarget({ path: file }, scope).error).toBeUndefined();
  });

  it("refuses files outside agent folders and steps with no file", () => {
    for (const file of [
      "../.ssh/authorized_keys",
      "/etc/passwd",
      ".claude/agents/../../x.md",
      ".claude/settings.json",
      ".bashrc",
      ".claude/agents/a.sh",
    ])
      expect(resolveStepTarget({ path: file }, scope).error).toContain(
        "outside agent folders",
      );
    // The settings file takes a hook or the status line, nothing else.
    for (const step of [
      { action: "write", path: ".claude/settings.json" },
      { action: "append", path: ".claude/settings.json" },
      {
        action: "merge-json",
        key: "permissions",
        path: ".claude/settings.json",
      },
      { action: "merge-json", key: "env", path: ".claude/settings.json" },
    ])
      expect(resolveStepTarget(step, scope).error).toContain(
        "outside agent folders",
      );
    for (const step of [
      { action: "merge-hooks", path: ".claude/settings.json" },
      {
        action: "merge-json",
        key: "statusLine",
        path: ".claude/settings.json",
      },
      { action: "write", path: ".claude/hooks/lint.sh" },
      { action: "write", path: ".claude/statuslines/git-line.py" },
    ])
      expect(resolveStepTarget(step, scope).error).toBeUndefined();
    for (const file of [
      ".claude/hooks/../x.sh",
      ".claude/hooks/a.exe",
      ".claude/hooks/a/b.sh",
    ])
      expect(
        resolveStepTarget({ action: "write", path: file }, scope).error,
      ).toContain("outside agent folders");
    expect(resolveStepTarget({}, scope).error).toBe(
      "The plan names no file for this step.",
    );
    expect(resolveStepTarget(undefined, scope).error).toBeDefined();
    expect(resolveStepTarget(null, scope).error).toBeDefined();
    expect(
      resolveStepTarget({ path: ".mcp.json" }, { ...scope, global: true })
        .error,
    ).toBe("This file has no per-user location. Run without --global.");
  });
});

describe("applyStep", () => {
  const write = { action: "write", content: "new\n" };

  it("creates, leaves, refuses and replaces a written file", () => {
    expect(applyStep(write, null)).toEqual({
      status: "create",
      content: "new\n",
    });
    expect(applyStep(write, "new\n")).toEqual({ status: "unchanged" });
    expect(applyStep(write, "old\n").status).toBe("conflict");
    expect(applyStep(write, "old\n", { force: true })).toEqual({
      status: "update",
      content: "new\n",
    });
    expect(applyStep({ action: "write" }, null).status).toBe("conflict");
  });

  it("appends a block once", () => {
    const step = { action: "append", content: "Rule.\n" };
    expect(applyStep(step, null)).toEqual({
      status: "create",
      content: "Rule.\n",
    });
    expect(applyStep(step, "# Notes\n")).toEqual({
      status: "update",
      content: "# Notes\n\nRule.\n",
    });
    expect(applyStep(step, "# Notes")).toEqual({
      status: "update",
      content: "# Notes\n\nRule.\n",
    });
    expect(applyStep(step, "# Notes\n\n").content).toBe("# Notes\n\nRule.\n");
    expect(applyStep(step, "").content).toBe("Rule.\n");
    expect(applyStep(step, "# Notes\n\nRule.\n")).toEqual({
      status: "unchanged",
    });
    expect(applyStep({ action: "append", content: "" }, null).status).toBe(
      "conflict",
    );
  });

  it("keeps the line ends of the file", () => {
    const step = { action: "append", content: "One.\nTwo.\n" };
    expect(applyStep(step, "One.\r\nTwo.\r\n").status).toBe("unchanged");
    expect(applyStep(step, "Mine.\r\n").content).toBe(
      "Mine.\r\n\r\nOne.\r\nTwo.\r\n",
    );
    expect(applyStep(step, "Mine.\r\nAlso\nmine.\n").content).toBe(
      "Mine.\r\nAlso\nmine.\n\nOne.\nTwo.\n",
    );
  });

  // Codex does not start with either of these files.
  it("never defines a Codex server twice", () => {
    const step = {
      action: "append",
      path: ".codex/config.toml",
      content:
        '[mcp_servers."my.docs"]\ncommand = "npx"\n\n[mcp_servers."my.docs".env]\nA = "b"\n',
    };
    for (const [existing, name] of [
      ['[mcp_servers."my.docs"]\nurl = "https://old.example.com"\n'],
      ["  [ mcp_servers . 'my.docs' ] # mine\n"],
      ['[mcp_servers."my.docs".env]\nA = "b"\n'],
      ['[mcp_servers]\n"my.docs" = { command = "npx" }\n'],
      ['[mcp_servers]\n"my.docs".command = "npx"\n'],
      ['mcp_servers."my.docs".command = "npx"\n'],
      ["mcp_servers = {}\n", "mcp_servers"],
      ['a = """\n[Style]\n"""\nmcp_servers."my.docs".command = "npx"\n'],
      [
        'a = """\n\\""" b\n[Style]\n"""\nmcp_servers."my.docs".command = "npx"\n',
      ],
      // What an earlier version of this command left behind.
      [`[mcp_servers."my.docs"]\nurl = "a"\n\n${step.content}`],
    ])
      for (const force of [false, true])
        expect(applyStep(step, existing, { force }), existing).toEqual({
          status: "conflict",
          message: `The file already defines ${name ?? "my.docs"}. Codex does not start when something is defined twice, so change it by hand.`,
        });
    for (const existing of [
      "[mcp_servers.my-docs]\n",
      '# [mcp_servers."my.docs"]\n',
      '[mcp_servers."my.docs2"]\n',
      '[features]\n"my.docs" = true\n',
      'a = """\n[mcp_servers."my.docs"]\n"""\n',
      '[[list]]\n"my.docs" = true\n',
      '[mcp_servers.fetch]\nargs = [\n  "my.docs"\n]\n',
      // Codex writes this when somebody allows a tool for good.
      '[mcp_servers."my.docs".tools.search]\napproval_mode = "approve"\n',
      "\n".repeat(20_000),
      `# ${'\\"'.repeat(200_000)}\na = 'b\n`,
      `a = ${'\\"'.repeat(200_000)}\n`,
    ])
      expect(applyStep(step, existing).status, existing).toBe("update");
  });

  it("merges servers into a JSON config and keeps what is there", () => {
    const step = {
      action: "merge-json",
      key: "mcpServers",
      value: { docs: { url: "https://example.com/mcp", type: "http" } },
    };
    expect(JSON.parse(applyStep(step, null).content)).toEqual({
      mcpServers: step.value,
    });
    expect(applyStep(step, null).status).toBe("create");
    expect(applyStep(step, "  ").status).toBe("update");
    const existing = JSON.stringify({
      theme: "dark",
      mcpServers: { other: { command: "x" } },
    });
    const merged = applyStep(step, existing);
    expect(merged.status).toBe("update");
    expect(JSON.parse(merged.content)).toEqual({
      theme: "dark",
      mcpServers: { other: { command: "x" }, docs: step.value.docs },
    });
    expect(
      applyStep(
        step,
        JSON.stringify({
          mcpServers: {
            docs: { type: "http", url: "https://example.com/mcp" },
          },
        }),
      ),
    ).toEqual({ status: "unchanged" });
  });

  it("refuses to change a server that is defined differently unless forced", () => {
    const step = {
      action: "merge-json",
      key: "mcpServers",
      value: { docs: { command: "new", args: ["a"] } },
    };
    const existing = JSON.stringify({
      mcpServers: { docs: { command: "old" } },
    });
    expect(applyStep(step, existing)).toEqual({
      status: "conflict",
      message:
        "Already defined with different settings: docs. Use --force to replace.",
    });
    expect(
      JSON.parse(applyStep(step, existing, { force: true }).content).mcpServers
        .docs,
    ).toEqual({ command: "new", args: ["a"] });
  });

  it("refuses a config it cannot merge into", () => {
    const step = { action: "merge-json", key: "mcpServers", value: { a: {} } };
    expect(applyStep(step, "{").message).toContain("not valid JSON");
    expect(applyStep(step, "[]").message).toBe(
      "The file is not a JSON object.",
    );
    expect(applyStep(step, '{"mcpServers":[]}').message).toBe(
      '"mcpServers" in the file is not an object.',
    );
    expect(
      applyStep({ ...step, value: JSON.parse('{"__proto__":{}}') }, null)
        .message,
    ).toBe("Refusing the entry name __proto__.");
    expect(applyStep({ ...step, value: {} }, null).status).toBe("conflict");
    expect(applyStep({ ...step, key: 1 }, null).status).toBe("conflict");
    expect(applyStep({ action: "delete" }, null).message).toBe(
      "Unknown step: delete",
    );
    expect(applyStep(undefined, null).status).toBe("conflict");
  });
});

describe("merge-hooks and planRunsCode", () => {
  const step = {
    action: "merge-hooks",
    path: ".claude/settings.json",
    value: { Stop: [{ hooks: [{ type: "command", command: "a.sh" }] }] },
  };

  it("creates the settings file, adds a hook once and keeps what is there", () => {
    const created = applyStep(step, null);
    expect(created.status).toBe("create");
    expect(JSON.parse(created.content ?? "")).toEqual({ hooks: step.value });
    expect(applyStep(step, created.content ?? "").status).toBe("unchanged");
    const merged = applyStep(
      step,
      JSON.stringify({
        hooks: { Stop: [{ hooks: [{ command: "b.sh" }] }], Start: [] },
      }),
    );
    expect(merged.status).toBe("update");
    expect(JSON.parse(merged.content ?? "").hooks).toEqual({
      Stop: [{ hooks: [{ command: "b.sh" }] }, ...step.value.Stop],
      Start: [],
    });
  });

  it("refuses settings it cannot merge into and malformed steps", () => {
    expect(applyStep(step, "{").status).toBe("conflict");
    expect(applyStep(step, "[]").status).toBe("conflict");
    expect(applyStep(step, '{"hooks":[]}').status).toBe("conflict");
    expect(applyStep(step, '{"hooks":{"Stop":{}}}').status).toBe("conflict");
    expect(applyStep({ ...step, value: {} }, null).status).toBe("conflict");
    expect(applyStep({ ...step, value: { Stop: {} } }, null).status).toBe(
      "conflict",
    );
    expect(
      applyStep({ ...step, value: JSON.parse('{"__proto__":[]}') }, null)
        .status,
    ).toBe("conflict");
  });

  it("decides from the steps whether a plan runs code", () => {
    expect(planRunsCode({ steps: [step] })).toBe(true);
    expect(
      planRunsCode({
        steps: [
          { action: "write", path: ".claude/agents/a.md", executable: true },
        ],
      }),
    ).toBe(true);
    expect(
      planRunsCode({
        steps: [{ action: "write", path: ".claude/hooks/a.sh" }],
      }),
    ).toBe(true);
    expect(
      planRunsCode({
        steps: [{ action: "merge-json", path: ".claude/settings.json" }],
      }),
    ).toBe(true);
    expect(
      planRunsCode({
        steps: [{ action: "write", path: ".claude/agents/a.md" }],
      }),
    ).toBe(false);
    expect(planRunsCode({})).toBe(false);
    expect(planRunsCode(null)).toBe(false);
  });
});

describe("renderInstallReport and isInstallPlan", () => {
  const plan = {
    schemaVersion: 1,
    entry: "agents/a",
    title: "A",
    client: "codex",
    url: "https://heyclau.de/entry/agents/a",
    supported: true,
    steps: [],
    notes: [{ kind: "safety", text: "Reads files." }],
  };

  it("prints what would happen, with the content, before writing", () => {
    expect(
      renderInstallReport(
        plan,
        [
          {
            relative: ".codex/agents/a.toml",
            status: "create",
            content: "x = 1\ny = 2\n",
          },
          { relative: "AGENTS.md", status: "unchanged", content: "kept" },
          { status: "conflict", message: "No file." },
        ],
        { write: false, showContent: true },
      ),
    ).toBe(
      [
        "A (agents/a) for codex",
        "  would create: .codex/agents/a.toml",
        "    | x = 1",
        "    | y = 2",
        "  already up to date: AGENTS.md",
        "  cannot write: (no file)",
        "    No file.",
        "  safety: Reads files.",
        "  https://heyclau.de/entry/agents/a",
      ].join("\n"),
    );
  });

  it("prints what was done, and the reason for an unsupported entry", () => {
    expect(
      renderInstallReport(
        { ...plan, title: "", notes: undefined },
        [{ relative: "AGENTS.md", status: "update", content: "x" }],
        { write: true, showContent: false },
      ),
    ).toBe(
      "agents/a (agents/a) for codex\n  updated: AGENTS.md\n  https://heyclau.de/entry/agents/a",
    );
    expect(
      renderInstallReport(
        { ...plan, supported: false, reason: "No file." },
        [],
        {
          write: false,
          showContent: true,
        },
      ),
    ).toBe(
      "A (agents/a) for codex\n  No file.\n  https://heyclau.de/entry/agents/a",
    );
  });

  it("recognizes a plan", () => {
    expect(isInstallPlan(plan)).toBe(true);
    expect(isInstallPlan({ ...plan, schemaVersion: 2 })).toBe(false);
    expect(isInstallPlan({ ...plan, steps: null })).toBe(false);
    expect(isInstallPlan(null)).toBe(false);
    expect(isInstallPlan([])).toBe(false);
  });
});

describe("runInstall", () => {
  let dir = "";
  let home = "";
  let lines: string[] = [];

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-install-"));
    home = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-home-"));
    lines = [];
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });

  const plans: Record<string, unknown> = {
    "agents/a": {
      schemaVersion: 1,
      entry: "agents/a",
      title: "A",
      client: "claude-code",
      url: "https://heyclau.de/entry/agents/a",
      supported: true,
      steps: [
        {
          action: "write",
          path: ".claude/agents/a.md",
          globalPath: ".claude/agents/a.md",
          content: "agent\n",
        },
      ],
      notes: [],
    },
    "mcp/docs": {
      schemaVersion: 1,
      entry: "mcp/docs",
      title: "Docs",
      client: "claude-code",
      url: "https://heyclau.de/entry/mcp/docs",
      supported: true,
      steps: [
        {
          action: "merge-json",
          path: ".mcp.json",
          key: "mcpServers",
          value: { docs: { type: "http", url: "https://example.com/mcp" } },
        },
        { action: "write", path: "../escape.md", content: "x\n" },
      ],
      notes: [],
    },
    "hooks/lint": {
      schemaVersion: 1,
      entry: "hooks/lint",
      title: "Lint",
      client: "claude-code",
      url: "https://heyclau.de/entry/hooks/lint",
      supported: false,
      reason: "Follow the entry page.",
      steps: [],
      notes: [],
    },
    "agents/odd": { schemaVersion: 9 },
    "hooks/fmt": {
      schemaVersion: 1,
      entry: "hooks/fmt",
      title: "Fmt",
      client: "claude-code",
      url: "https://heyclau.de/entry/hooks/fmt",
      supported: true,
      runsCode: true,
      steps: [
        {
          action: "write",
          path: ".claude/hooks/fmt.sh",
          content: "#!/usr/bin/env bash\necho fmt\n",
          executable: true,
        },
        {
          action: "merge-hooks",
          path: ".claude/settings.json",
          value: {
            Stop: [
              { hooks: [{ type: "command", command: ".claude/hooks/fmt.sh" }] },
            ],
          },
        },
      ],
      notes: [],
    },
  };

  const fetchImpl = (async (url: string) => {
    const key = /entries\/([^/]+\/[^/]+)\/install/.exec(url)?.[1] ?? "";
    if (key === "agents/down") return new Response("no", { status: 503 });
    if (key === "agents/text") return new Response("<html>", { status: 200 });
    if (key === "agents/huge")
      return new Response("x".repeat(2_000_001), { status: 200 });
    if (key === "agents/throw") throw "offline";
    if (!(key in plans)) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(plans[key]), { status: 200 });
  }) as unknown as typeof fetch;

  let answer = false;
  let questions: string[] = [];
  const run = (argv: string[]) =>
    runInstall(argv, {
      env: {},
      cwd: dir,
      home,
      fetchImpl,
      print: (line: string) => lines.push(line),
      confirm: async (question: string) => {
        questions.push(question);
        return answer;
      },
    });

  it("shows a hook's script and asks before installing it, and installs nothing on no", async () => {
    answer = false;
    questions = [];
    expect(await run(["hooks/fmt", "--write"])).toBe(1);
    expect(questions).toEqual([
      "hooks/fmt installs a script claude-code runs on its own. Install it?",
    ]);
    expect(lines.join("\n")).toContain("| echo fmt");
    expect(lines.join("\n")).toContain("--allow-scripts");
    expect(fs.existsSync(path.join(dir, ".claude"))).toBe(false);
  });

  it("installs a hook after a yes: executable script and a registered hook", async () => {
    answer = true;
    questions = [];
    fs.mkdirSync(path.join(dir, ".claude"));
    fs.writeFileSync(
      path.join(dir, ".claude/settings.json"),
      JSON.stringify({
        model: "x",
        hooks: { Stop: [{ hooks: [{ command: "keep" }] }] },
      }),
    );
    expect(await run(["hooks/fmt", "--write"])).toBe(0);
    expect(questions).toHaveLength(1);
    const script = path.join(dir, ".claude/hooks/fmt.sh");
    expect(fs.statSync(script).mode & 0o111).toBe(0o111);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(dir, ".claude/settings.json"), "utf8"),
      ),
    ).toEqual({
      model: "x",
      hooks: {
        Stop: [
          { hooks: [{ command: "keep" }] },
          { hooks: [{ type: "command", command: ".claude/hooks/fmt.sh" }] },
        ],
      },
    });
    lines = [];
    questions = [];
    expect(await run(["hooks/fmt", "--write"])).toBe(0);
    expect(questions).toEqual([]);
    expect(lines.join("\n")).toContain("already up to date");
  });

  it("installs a hook without asking with --allow-scripts, and never asks for a dry run", async () => {
    answer = false;
    questions = [];
    expect(await run(["hooks/fmt"])).toBe(0);
    expect(questions).toEqual([]);
    expect(
      await run(["hooks/fmt", "--write", "--allow-scripts", "--json"]),
    ).toBe(0);
    expect(questions).toEqual([]);
    expect(fs.existsSync(path.join(dir, ".claude/hooks/fmt.sh"))).toBe(true);
    expect(await run(["agents/a", "--write"])).toBe(0);
    expect(questions).toEqual([]);
  });

  it("prints help", async () => {
    expect(await run(["--help"])).toBe(0);
    expect(lines.join("\n")).toContain("Usage:");
  });

  it("prints the plan and writes nothing by default", async () => {
    expect(await run(["agents/a"])).toBe(0);
    expect(lines.join("\n")).toContain("would create: .claude/agents/a.md");
    expect(lines.join("\n")).toContain("| agent");
    expect(lines.at(-1)).toContain("Nothing was written");
    expect(fs.existsSync(path.join(dir, ".claude"))).toBe(false);
  });

  it("writes into the project, then reports it is up to date", async () => {
    expect(await run(["agents/a", "--write"])).toBe(0);
    expect(fs.readFileSync(path.join(dir, ".claude/agents/a.md"), "utf8")).toBe(
      "agent\n",
    );
    expect(lines.join("\n")).toContain("created: .claude/agents/a.md");
    lines = [];
    expect(await run(["agents/a", "--write"])).toBe(0);
    expect(lines.join("\n")).toContain("already up to date");
  });

  it("writes into the home directory with --global and a project with --dir", async () => {
    expect(await run(["agents/a", "--write", "--global"])).toBe(0);
    expect(fs.existsSync(path.join(home, ".claude/agents/a.md"))).toBe(true);
    expect(await run(["agents/a", "--write", "--dir", "sub"])).toBe(0);
    expect(fs.existsSync(path.join(dir, "sub/.claude/agents/a.md"))).toBe(true);
  });

  it("writes none of an entry's files when one step cannot be written", async () => {
    expect(await run(["mcp/docs", "--write", "--json"])).toBe(1);
    expect(fs.existsSync(path.join(dir, ".mcp.json"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "..", "escape.md"))).toBe(false);
    const report = JSON.parse(lines.join("\n"));
    expect(report.entries[0]).toMatchObject({
      entry: "mcp/docs",
      written: false,
      steps: [
        { status: "create", file: path.join(dir, ".mcp.json") },
        { status: "conflict" },
      ],
    });
  });

  it("keeps a different existing file unless forced", async () => {
    fs.mkdirSync(path.join(dir, ".claude/agents"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude/agents/a.md"), "mine\n");
    expect(await run(["agents/a", "--write"])).toBe(1);
    expect(fs.readFileSync(path.join(dir, ".claude/agents/a.md"), "utf8")).toBe(
      "mine\n",
    );
    expect(await run(["agents/a", "--write", "--force"])).toBe(0);
    expect(fs.readFileSync(path.join(dir, ".claude/agents/a.md"), "utf8")).toBe(
      "agent\n",
    );
  });

  it("reports unsupported entries and failed requests, and carries on", async () => {
    expect(
      await run([
        "hooks/lint",
        "agents/missing",
        "agents/down",
        "agents/text",
        "agents/huge",
        "agents/odd",
        "agents/throw",
        "agents/a",
      ]),
    ).toBe(1);
    const output = lines.join("\n");
    expect(output).toContain("Follow the entry page.");
    expect(output).toContain("agents/missing\n  No such entry.");
    expect(output).toContain("agents/down\n  The site answered 503.");
    expect(output).toContain(
      "agents/text\n  The site did not answer with JSON.",
    );
    expect(output).toContain("agents/huge\n  The plan is too large.");
    expect(output).toContain(
      "agents/odd\n  The site answered with a plan this version",
    );
    expect(output).toContain("agents/throw\n  offline");
    expect(output).toContain("would create: .claude/agents/a.md");
    expect(output).not.toContain("Nothing was written");
  });

  it("reports failures as JSON", async () => {
    expect(await run(["agents/missing", "hooks/lint", "--json"])).toBe(1);
    expect(JSON.parse(lines.join("\n")).entries).toEqual([
      { entry: "agents/missing", error: "No such entry." },
      {
        entry: "hooks/lint",
        client: "claude-code",
        supported: false,
        reason: "Follow the entry page.",
        written: false,
        steps: [],
      },
    ]);
  });
});
