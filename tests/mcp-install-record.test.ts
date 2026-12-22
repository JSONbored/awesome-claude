import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseInstallArgs } from "../packages/mcp/src/install-lib.js";
import {
  INSTALL_RECORD_PATH,
  contentHash,
  installedBlock,
  parseInstallRecord,
  recordInstall,
  recordedFileState,
  renderInstallList,
  resolveRecordedFile,
  selectInstalls,
  serializeInstallRecord,
  unchangedSinceInstall,
  valueHash,
} from "../packages/mcp/src/install-record-lib.js";
import { runInstall, runList, runUpdate } from "../packages/mcp/src/install.js";

const agentPlan = (content = "agent\n") => ({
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
      content,
    },
  ],
  notes: [],
});
const mcpPlan = (url = "https://example.com/mcp") => ({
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
      value: { docs: { type: "http", url } },
    },
  ],
  notes: [],
});
const hookPlan = (script = "#!/usr/bin/env bash\necho fmt\n") => ({
  schemaVersion: 1,
  entry: "hooks/fmt",
  title: "Fmt",
  client: "claude-code",
  url: "https://heyclau.de/entry/hooks/fmt",
  supported: true,
  steps: [
    {
      action: "write",
      path: ".claude/hooks/fmt.sh",
      content: script,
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
});
const codexPlan = (entry: string, path: string, content: string) => ({
  ...agentPlan(),
  entry,
  client: "codex",
  steps: [{ action: "append", path, content }],
});
const results = (plan: { steps: { path: string }[] }, status = "create") =>
  plan.steps.map((step) => ({ status, relative: step.path }));

describe("hashes", () => {
  it("hash text, and JSON values whatever their key order", () => {
    expect(contentHash("agent\n")).toMatch(/^[a-f0-9]{64}$/);
    expect(contentHash("a")).not.toBe(contentHash("b"));
    expect(valueHash({ a: 1, b: [{ d: 1, c: 2 }] })).toBe(
      valueHash({ b: [{ c: 2, d: 1 }], a: 1 }),
    );
    expect(valueHash({ a: 1 })).not.toBe(valueHash({ a: 2 }));
  });
});

describe("parseInstallRecord and serializeInstallRecord", () => {
  it("treats a missing or empty file as nothing installed", () => {
    expect(parseInstallRecord(null)).toEqual({ installs: [] });
    expect(parseInstallRecord("  \n")).toEqual({ installs: [] });
  });

  it("refuses a file that is not a record", () => {
    expect(() => parseInstallRecord("{")).toThrow("not valid JSON");
    expect(() => parseInstallRecord("[]")).toThrow("this version understands");
    expect(() =>
      parseInstallRecord('{"schemaVersion":2,"installs":[]}'),
    ).toThrow("this version understands");
    expect(() => parseInstallRecord('{"schemaVersion":1}')).toThrow(
      "this version understands",
    );
  });

  it("round-trips a record, sorted by entry", () => {
    let record = parseInstallRecord(null);
    record = recordInstall(record, mcpPlan(), results(mcpPlan()), "2026-01-02");
    record = recordInstall(
      record,
      agentPlan(),
      results(agentPlan()),
      "2026-01-03",
    );
    const text = serializeInstallRecord(record);
    expect(text.endsWith("\n")).toBe(true);
    const parsed = parseInstallRecord(text);
    expect(parsed).toEqual(record);
    expect(parsed.installs.map((item) => item.entry)).toEqual([
      "agents/a",
      "mcp/docs",
    ]);
    expect(parsed.installs[0].files).toEqual([
      {
        path: ".claude/agents/a.md",
        action: "write",
        sha256: contentHash("agent\n"),
      },
    ]);
    expect(parsed.installs[1].files[0]).toMatchObject({
      action: "merge-json",
      key: "mcpServers",
      values: {
        docs: valueHash({ type: "http", url: "https://example.com/mcp" }),
      },
    });
  });

  it("drops entries, clients, files and dates it does not accept", () => {
    const hash = contentHash("x");
    const parsed = parseInstallRecord(
      JSON.stringify({
        schemaVersion: 1,
        installs: [
          "nope",
          { entry: "../etc", client: "claude-code", files: [] },
          { entry: "agents/a", client: "emacs", files: [] },
          {
            entry: "agents/b",
            client: "codex",
            title: 7,
            installedAt: "never",
            updatedAt: "2026-01-02T00:00:00.000Z",
            files: [
              "nope",
              { path: 3, action: "write" },
              { path: "a.md", action: "delete" },
              { path: "a.md", action: "write", sha256: "short" },
              { path: "b.md", action: "write", sha256: hash },
              { path: ".mcp.json", action: "merge-json", key: 1, values: {} },
              {
                path: ".mcp.json",
                action: "merge-json",
                key: "mcpServers",
                values: { ok: hash, bad: "x", worse: 4 },
              },
              { path: "AGENTS.md", action: "append", sha256: hash },
              { path: "x", action: "append", sha256: hash, length: 5 },
            ],
          },
          { entry: "agents/b", client: "codex", files: [] },
          { entry: "agents/c", client: "codex" },
        ],
      }),
    );
    expect(parsed.installs).toEqual([
      {
        entry: "agents/b",
        client: "codex",
        title: "",
        installedAt: "",
        updatedAt: "2026-01-02T00:00:00.000Z",
        files: [
          { path: "b.md", action: "write", sha256: hash },
          {
            path: ".mcp.json",
            action: "merge-json",
            key: "mcpServers",
            values: { ok: hash },
          },
          { path: "AGENTS.md", action: "append", sha256: hash },
          { path: "x", action: "append", sha256: hash, length: 5 },
        ],
      },
      {
        entry: "agents/c",
        client: "codex",
        title: "",
        installedAt: "",
        updatedAt: "",
        files: [],
      },
    ]);
  });
});

describe("recordInstall", () => {
  it("keeps the first install date and replaces the entry's record", () => {
    let record = recordInstall(
      { installs: [] },
      agentPlan(),
      results(agentPlan()),
      "2026-01-01",
    );
    record = recordInstall(
      record,
      agentPlan("newer\n"),
      results(agentPlan(), "update"),
      "2026-02-01",
    );
    expect(record.installs).toHaveLength(1);
    expect(record.installs[0]).toMatchObject({
      installedAt: "2026-01-01",
      updatedAt: "2026-02-01",
      files: [{ sha256: contentHash("newer\n") }],
    });
  });

  it("records the same entry once per client and leaves out unwritten steps", () => {
    let record = recordInstall(
      { installs: [] },
      agentPlan(),
      results(agentPlan()),
      "2026-01-01",
    );
    record = recordInstall(
      record,
      { ...agentPlan(), client: "codex", title: undefined },
      [{ status: "conflict" }],
      "2026-01-01",
    );
    expect(record.installs.map((item) => item.client)).toEqual([
      "claude-code",
      "codex",
    ]);
    expect(record.installs[1]).toMatchObject({ title: "", files: [] });
  });
});

describe("unchangedSinceInstall", () => {
  const record = recordInstall(
    recordInstall({ installs: [] }, agentPlan(), results(agentPlan()), "now"),
    mcpPlan(),
    results(mcpPlan()),
    "now",
  );
  const [agent, mcp] = record.installs;
  const write = agentPlan("newer\n").steps[0];
  const merge = mcpPlan("https://example.com/v2").steps[0];
  const config = (docs: unknown) =>
    JSON.stringify({ mcpServers: { docs, other: { url: "x" } } });

  it("is true for a written file that still has the installed text", () => {
    expect(
      unchangedSinceInstall(agent, write, ".claude/agents/a.md", "agent\n"),
    ).toBe(true);
    expect(
      unchangedSinceInstall(agent, write, ".claude/agents/a.md", "mine\n"),
    ).toBe(false);
    expect(
      unchangedSinceInstall(agent, write, ".claude/agents/a.md", null),
    ).toBe(false);
    expect(
      unchangedSinceInstall(agent, write, ".claude/agents/other.md", "agent\n"),
    ).toBe(false);
    expect(
      unchangedSinceInstall(undefined, write, ".claude/agents/a.md", "agent\n"),
    ).toBe(false);
  });

  it("is true for a merged entry that still has the installed value", () => {
    const installed = { url: "https://example.com/mcp", type: "http" };
    expect(
      unchangedSinceInstall(mcp, merge, ".mcp.json", config(installed)),
    ).toBe(true);
    expect(
      unchangedSinceInstall(
        mcp,
        merge,
        ".mcp.json",
        config({ ...installed, headers: { a: "b" } }),
      ),
    ).toBe(false);
    // The entry was removed: adding it again clashes with nothing.
    expect(
      unchangedSinceInstall(mcp, merge, ".mcp.json", '{"mcpServers":{}}'),
    ).toBe(true);
    expect(unchangedSinceInstall(mcp, merge, ".mcp.json", "{")).toBe(false);
    expect(unchangedSinceInstall(mcp, merge, ".mcp.json", "[]")).toBe(false);
    expect(
      unchangedSinceInstall(
        mcp,
        { ...merge, key: "servers" },
        ".mcp.json",
        config(installed),
      ),
    ).toBe(false);
    expect(
      unchangedSinceInstall(
        mcp,
        { ...merge, value: { extra: {} } },
        ".mcp.json",
        JSON.stringify({ mcpServers: { extra: { mine: true } } }),
      ),
    ).toBe(false);
  });

  it("is false for steps that only ever add", () => {
    const hook = recordInstall(
      { installs: [] },
      hookPlan(),
      results(hookPlan()),
      "now",
    ).installs[0];
    expect(
      unchangedSinceInstall(
        hook,
        hookPlan().steps[1],
        ".claude/settings.json",
        "{}",
      ),
    ).toBe(false);
  });
});

describe("resolveRecordedFile and recordedFileState", () => {
  const scope = { global: false, home: "/home/u", dir: "/work/app" };

  it("resolves files a plan may write and refuses the rest", () => {
    expect(
      resolveRecordedFile(
        { path: ".claude/agents/a.md", action: "write" },
        scope,
      ),
    ).toMatchObject({ target: path.join("/work/app", ".claude/agents/a.md") });
    expect(
      resolveRecordedFile(
        { path: ".mcp.json", action: "merge-json", key: "mcpServers" },
        { ...scope, global: true },
      ),
    ).toMatchObject({ target: path.join("/home/u", ".mcp.json") });
    expect(
      resolveRecordedFile(
        { path: ".claude/settings.json", action: "merge-hooks" },
        scope,
      ).target,
    ).toBe(path.join("/work/app", ".claude/settings.json"));
    expect(
      resolveRecordedFile(
        { path: ".claude/settings.json", action: "merge-json", key: "x" },
        scope,
      ).target,
    ).toBe(path.join("/work/app", ".claude/settings.json"));
    for (const file of [
      { path: "../../etc/passwd", action: "write" },
      { path: "/etc/passwd", action: "write" },
      { path: ".ssh/id_ed25519", action: "write" },
      { path: ".claude/settings.json", action: "write" },
    ])
      expect(resolveRecordedFile(file, scope).error).toBeTruthy();
  });

  it("tells an untouched file from a changed or missing one", () => {
    const file = { path: "a", action: "write", sha256: contentHash("agent\n") };
    expect(recordedFileState(file, "agent\n")).toBe("ok");
    expect(recordedFileState(file, "mine\n")).toBe("changed");
    expect(recordedFileState(file, null)).toBe("missing");
    expect(recordedFileState({ path: "b", action: "append" }, "any")).toBe(
      "ok",
    );
    expect(recordedFileState({ path: "b", action: "append" }, null)).toBe(
      "missing",
    );
  });
});

describe("renderInstallList and selectInstalls", () => {
  const record = recordInstall(
    recordInstall(
      { installs: [] },
      agentPlan(),
      results(agentPlan()),
      "2026-01-05T10:00:00.000Z",
    ),
    mcpPlan(),
    results(mcpPlan()),
    "",
  );

  it("prints entries, files and their state", () => {
    const text = renderInstallList([
      {
        install: record.installs[0],
        files: [
          { path: ".claude/agents/a.md", state: "changed" },
          { path: "gone.md", state: "missing" },
          { path: "odd", state: "refused" },
        ],
      },
      {
        install: record.installs[1],
        files: [{ path: ".mcp.json", state: "ok" }],
      },
    ]);
    expect(text).toContain("agents/a for claude-code  2026-01-05");
    expect(text).toContain(".claude/agents/a.md  (changed since install)");
    expect(text).toContain("gone.md  (missing)");
    expect(text).toContain("odd  (not a file this command manages)");
    expect(text).toContain("mcp/docs for claude-code\n  .mcp.json\n");
    expect(text).toContain("2 entries.");
    expect(
      renderInstallList([{ install: record.installs[0], files: [] }]),
    ).toContain("1 entry.");
  });

  it("says when nothing is installed", () => {
    expect(renderInstallList([])).toContain("in this project");
    expect(renderInstallList([], { global: true })).toContain("for your user");
  });

  it("selects every install, or the named ones", () => {
    expect(selectInstalls(record)).toEqual({
      installs: record.installs,
      unknown: [],
    });
    expect(selectInstalls(record, ["mcp/docs", "rules/x"])).toEqual({
      installs: [record.installs[1]],
      unknown: ["rules/x"],
    });
  });
});

describe("list and update arguments", () => {
  it("take no entries or write flags for list", () => {
    expect(parseInstallArgs(["--global", "--json"], {}, "list")).toMatchObject({
      global: true,
      json: true,
      entries: [],
    });
    for (const argv of [
      ["agents/a"],
      ["--write"],
      ["--force"],
      ["--allow-scripts"],
      ["--client", "codex"],
    ])
      expect(() => parseInstallArgs(argv, {}, "list")).toThrow(
        "heyclaude-mcp list does not take",
      );
    expect(() => parseInstallArgs(["--nope"], {}, "list")).toThrow(
      "Unknown option",
    );
  });

  it("take optional entries and no client for update", () => {
    expect(parseInstallArgs([], {}, "update").entries).toEqual([]);
    expect(
      parseInstallArgs(["agents/a,mcp/docs", "--write"], {}, "update"),
    ).toMatchObject({ entries: ["agents/a", "mcp/docs"], write: true });
    expect(() => parseInstallArgs(["--client", "codex"], {}, "update")).toThrow(
      "heyclaude-mcp update does not take --client",
    );
    expect(() => parseInstallArgs([], {}, "install")).toThrow(
      "Name at least one entry",
    );
  });
});

describe("runInstall, runList and runUpdate", () => {
  let dir = "";
  let home = "";
  let lines: string[] = [];
  let plans: Record<string, unknown> = {};
  let answer = false;
  let questions: string[] = [];
  let requests: string[] = [];

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-record-"));
    home = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-record-home-"));
    lines = [];
    questions = [];
    requests = [];
    answer = false;
    plans = {
      "agents/a": agentPlan(),
      "mcp/docs": mcpPlan(),
      "hooks/fmt": hookPlan(),
    };
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });

  const fetchImpl = (async (url: string) => {
    requests.push(url);
    const key = /entries\/([^/]+\/[^/]+)\/install/.exec(url)?.[1] ?? "";
    if (!(key in plans)) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(plans[key]), { status: 200 });
  }) as unknown as typeof fetch;
  const context = () => ({
    env: {},
    cwd: dir,
    home,
    fetchImpl,
    print: (line: string) => lines.push(line),
    confirm: async (question: string) => {
      questions.push(question);
      return answer;
    },
    now: () => "2026-03-04T05:06:07.000Z",
  });
  const install = (argv: string[]) => runInstall(argv, context());
  const list = (argv: string[] = []) => runList(argv, context());
  const update = (argv: string[] = []) => runUpdate(argv, context());
  const file = (relative: string, base = dir) => path.join(base, relative);
  const read = (relative: string, base = dir) =>
    fs.readFileSync(file(relative, base), "utf8");
  const output = () => lines.join("\n");
  const record = (base = dir) =>
    parseInstallRecord(read(INSTALL_RECORD_PATH, base));

  it("records an install only when it writes", async () => {
    expect(await install(["agents/a"])).toBe(0);
    expect(fs.existsSync(file(".heyclaude"))).toBe(false);
    expect(await install(["agents/a", "mcp/docs", "--write"])).toBe(0);
    expect(record().installs).toMatchObject([
      {
        entry: "agents/a",
        client: "claude-code",
        title: "A",
        installedAt: "2026-03-04T05:06:07.000Z",
        files: [{ path: ".claude/agents/a.md", action: "write" }],
      },
      { entry: "mcp/docs", files: [{ path: ".mcp.json" }] },
    ]);
  });

  it("records into the home directory with --global", async () => {
    expect(await install(["agents/a", "--write", "--global"])).toBe(0);
    expect(record(home).installs).toHaveLength(1);
    expect(fs.existsSync(file(".heyclaude"))).toBe(false);
  });

  it("does not record an entry that was not installed", async () => {
    fs.mkdirSync(file(".claude/agents"), { recursive: true });
    fs.writeFileSync(file(".claude/agents/a.md"), "mine\n");
    expect(await install(["agents/a", "agents/none", "--write"])).toBe(1);
    expect(await install(["hooks/fmt", "--write"])).toBe(1);
    expect(fs.existsSync(file(".heyclaude"))).toBe(false);
  });

  it("installs but leaves a record it cannot read as it is", async () => {
    fs.mkdirSync(file(".heyclaude"));
    fs.writeFileSync(file(INSTALL_RECORD_PATH), "{broken");
    expect(await install(["agents/a", "--write"])).toBe(0);
    expect(read(".claude/agents/a.md")).toBe("agent\n");
    expect(read(INSTALL_RECORD_PATH)).toBe("{broken");
    expect(output()).toContain("Not recorded for list and update");
    lines = [];
    expect(await list()).toBe(1);
    expect(output()).toContain("not valid JSON");
    lines = [];
    expect(await list(["--json"])).toBe(1);
    expect(JSON.parse(output()).error).toContain("not valid JSON");
    lines = [];
    expect(await update()).toBe(1);
    expect(output()).toContain("not valid JSON");
    lines = [];
    expect(await update(["--json"])).toBe(1);
    expect(JSON.parse(output()).error).toContain("not valid JSON");
  });

  it("lists nothing, then what is installed and what changed", async () => {
    expect(await list(["--help"])).toBe(0);
    expect(output()).toContain("heyclaude-mcp list");
    lines = [];
    expect(await list()).toBe(0);
    expect(output()).toContain("Nothing is recorded as installed");
    expect(requests).toEqual([]);

    await install(["agents/a", "mcp/docs", "--write"]);
    lines = [];
    expect(await list()).toBe(0);
    expect(output()).toContain("agents/a for claude-code  2026-03-04");
    expect(output()).toContain("  .claude/agents/a.md\n");
    expect(output()).toContain("2 entries.");

    fs.writeFileSync(file(".claude/agents/a.md"), "mine\n");
    fs.rmSync(file(".mcp.json"));
    lines = [];
    expect(await list(["--json"])).toBe(0);
    expect(JSON.parse(output()).installs).toMatchObject([
      {
        entry: "agents/a",
        files: [{ path: ".claude/agents/a.md", state: "changed" }],
      },
      { entry: "mcp/docs", files: [{ path: ".mcp.json", state: "missing" }] },
    ]);
  });

  describe("with Codex's files", () => {
    const CONFIG = ".codex/config.toml";
    const server = (version: string, more = "") =>
      `[mcp_servers.docs]\ncommand = "npx"\nargs = ["docs@${version}"]\n${more}`;
    const publish = (rule: string, config: string) => {
      plans["rules/r"] = codexPlan("rules/r", "AGENTS.md", `${rule}\n`);
      plans["mcp/docs"] = codexPlan("mcp/docs", CONFIG, config);
    };
    const installBoth = async () => {
      fs.mkdirSync(file(".codex"));
      fs.writeFileSync(file("AGENTS.md"), "# Mine\n");
      fs.writeFileSync(file(CONFIG), 'model = "a"\n');
      publish("Rule 1.", server("1", 'cwd = "/a"\n'));
      const both = ["rules/r", "mcp/docs", "--client", "codex", "--write"];
      expect(await install(both)).toBe(0);
      lines = [];
    };

    it("puts the new version in the place of the old one", async () => {
      await installBoth();
      fs.appendFileSync(file("AGENTS.md"), "\nMore.\n");
      const more = '\n[mcp_servers.docs.tools.a]\napproval_mode = "approve"\n';
      fs.appendFileSync(file(CONFIG), more);
      // One line less, so the old text contains the new one.
      publish("Rule 2.", server("1"));
      expect(await update(["--write"])).toBe(0);
      expect(read("AGENTS.md")).toBe("# Mine\n\nRule 2.\n\nMore.\n");
      expect(read(CONFIG)).toBe(`model = "a"\n\n${server("1")}${more}`);
      publish("Rule 3.", server("2"));
      expect(await update(["--write"])).toBe(0);
      expect(read(CONFIG)).toBe(`model = "a"\n\n${server("2")}${more}`);
      lines = [];
      expect(await update(["--write"])).toBe(0);
      expect(output()).toContain("Everything is up to date.");
    });

    it("says before it writes what it will do", async () => {
      await installBoth();
      publish("Rule 2.", server("2"));
      const both = ["rules/r", "mcp/docs", "--client", "codex"];
      expect(await install(both)).toBe(0);
      expect(output()).toContain("would update: AGENTS.md");
      expect(output()).toContain(`would update: ${CONFIG}`);
    });

    it("leaves a text alone that somebody changed", async () => {
      await installBoth();
      const rule = read("AGENTS.md").replace("Rule", "My rule");
      fs.writeFileSync(file("AGENTS.md"), rule);
      // A line below the block belongs to the same server.
      fs.appendFileSync(file(CONFIG), "enabled = false\n");
      const config = read(CONFIG);
      publish("Rule 2.", server("2"));
      expect(await update(["--write"])).toBe(1);
      expect(output()).toContain("The text of the earlier install has changed");
      expect(output()).toContain("The file already defines docs.");
      expect(read("AGENTS.md")).toBe(rule);
      expect(read(CONFIG)).toBe(config);
      expect(await update(["--write", "--force"])).toBe(1);
      expect(read("AGENTS.md")).toBe(`${rule}\nRule 2.\n`);
      expect(read(CONFIG)).toBe(config);
    });

    it("replaces its own text, not the same words above it", async () => {
      await installBoth();
      const above = read("AGENTS.md").replace("# Mine", "# Mine\nSee: Rule 1.");
      fs.writeFileSync(file("AGENTS.md"), above);
      publish("Rule 2.", server("2"));
      expect(await update(["--write"])).toBe(0);
      expect(read("AGENTS.md")).toBe("# Mine\nSee: Rule 1.\n\nRule 2.\n");
    });

    it("does not bring back a server that somebody took out", async () => {
      await installBoth();
      fs.writeFileSync(file(CONFIG), 'model = "a"\n');
      expect(await update(["--write"])).toBe(0);
      publish("Rule 1.", server("2"));
      expect(await update(["--write"])).toBe(0);
      expect(output()).toContain(`removed by hand: ${CONFIG}`);
      expect(read(CONFIG)).toBe('model = "a"\n');
      // The first version is back, and it is still an old one.
      const back = `model = "a"\n\n${server("1", 'cwd = "/a"\n')}`;
      fs.writeFileSync(file(CONFIG), back);
      expect(await update(["--write"])).toBe(0);
      expect(read(CONFIG)).toBe(`model = "a"\n\n${server("2")}`);
      fs.writeFileSync(file(CONFIG), 'model = "a"\n');
      expect(await install(["mcp/docs", "--client", "codex", "--write"])).toBe(
        0,
      );
      expect(read(CONFIG)).toBe(`model = "a"\n\n${server("2")}`);
    });

    it("gives up on a record that would take too long to follow", () => {
      const step = { action: "append", path: "AGENTS.md", content: "x" };
      const recorded = (length: number) =>
        ({
          files: [{ path: "AGENTS.md", action: "append", sha256: "0", length }],
        }) as unknown as Parameters<typeof installedBlock>[0];
      const text = "a\n".repeat(500_000);
      for (const length of [100_001, 500_001])
        expect(
          installedBlock(recorded(length), step, "AGENTS.md", text),
        ).toBeNull();
    });

    it("replaces only servers in the config, whatever a record says", () => {
      const text = 'sandbox_mode = "read-only"';
      const step = { action: "append", path: CONFIG, content: server("1") };
      const install = {
        files: [
          {
            path: CONFIG,
            action: "append",
            sha256: contentHash(text),
            length: text.length,
          },
        ],
      } as unknown as Parameters<typeof installedBlock>[0];
      expect(installedBlock(install, step, CONFIG, `${text}\n`)).toBeNull();
      const older = {
        files: [{ path: CONFIG, action: "append" }],
      } as unknown as Parameters<typeof installedBlock>[0];
      expect(installedBlock(older, step, CONFIG, server("1"))).toBeNull();
      expect(installedBlock(undefined, step, CONFIG, "")).toBeUndefined();
    });
  });

  it("keeps what somebody filled in while there is nothing new", async () => {
    plans["mcp/docs"] = mcpPlan("https://example.com/YOUR_KEY");
    expect(
      await install(["mcp/docs", "hooks/fmt", "--write", "--allow-scripts"]),
    ).toBe(0);
    const filled = read(".mcp.json").replace("YOUR_KEY", "abc");
    fs.writeFileSync(file(".mcp.json"), filled);
    fs.writeFileSync(file(".claude/settings.json"), "{}");
    fs.writeFileSync(file(".claude/hooks/fmt.sh"), "mine\n");
    lines = [];
    expect(await update(["--write"])).toBe(0);
    expect(output()).toContain("Everything is up to date.");
    expect(read(".mcp.json")).toBe(filled);
    expect(read(".claude/settings.json")).toBe("{}");
    // Something new does not overwrite it either.
    plans["mcp/docs"] = mcpPlan("https://example.com/v2/YOUR_KEY");
    expect(await update(["mcp/docs", "--write"])).toBe(1);
    expect(read(".mcp.json")).toBe(filled);
    // A server that somebody took out stays out.
    fs.writeFileSync(file(".mcp.json"), '{ "mcpServers": {} }');
    expect(await update(["mcp/docs", "--write"])).toBe(0);
    expect(output()).toContain("removed by hand: .mcp.json");
    expect(read(".mcp.json")).toBe('{ "mcpServers": {} }');
    // So does a file that somebody deleted.
    fs.rmSync(file(".claude/hooks/fmt.sh"));
    plans["hooks/fmt"] = hookPlan("#!/usr/bin/env bash\necho new\n");
    expect(await update(["hooks/fmt", "--write"])).toBe(0);
    expect(fs.existsSync(file(".claude/hooks/fmt.sh"))).toBe(false);
  });

  it("says what the user has to supply", async () => {
    plans["mcp/docs"] = codexPlan(
      "mcp/docs",
      ".codex/config.toml",
      '[mcp_servers.docs]\ncommand = "npx"\nenv_vars = ["DOCS_KEY"]\n\n[mcp_servers.docs.env]\nDOCS_HOST = "yourspace.example.com"\nOTHER_KEY = ""\nMODE = "fast"\n',
    );
    expect(await install(["mcp/docs", "--client", "codex"])).toBe(0);
    expect(output()).toContain("  set these variables: DOCS_KEY\n");
    // A key must not go to the host of the example.
    expect(output()).toContain(
      "  replace the examples in the file: DOCS_HOST\n",
    );
    expect(output()).toContain("  fill in the ones that you need: OTHER_KEY\n");
  });

  it("refuses the plan of another entry", async () => {
    plans["agents/b"] = agentPlan();
    expect(await install(["agents/b", "--write"])).toBe(1);
    expect(output()).toContain("the plan of another entry");
    expect(fs.existsSync(file(".claude"))).toBe(false);
  });

  it("never reads a recorded file outside agent folders", async () => {
    fs.mkdirSync(file(".heyclaude"));
    fs.writeFileSync(
      file(INSTALL_RECORD_PATH),
      JSON.stringify({
        schemaVersion: 1,
        installs: [
          {
            entry: "agents/a",
            client: "claude-code",
            files: [
              {
                path: "../secret.txt",
                action: "write",
                sha256: contentHash("s"),
              },
            ],
          },
        ],
      }),
    );
    expect(await list(["--json"])).toBe(0);
    expect(JSON.parse(output()).installs[0].files).toEqual([
      { path: "../secret.txt", state: "refused" },
    ]);
  });

  it("reports everything is up to date, and help", async () => {
    expect(await update(["--help"])).toBe(0);
    expect(output()).toContain("heyclaude-mcp update");
    lines = [];
    expect(await update()).toBe(0);
    expect(output()).toContain("Nothing is recorded as installed");
    await install(["agents/a", "--write"]);
    lines = [];
    expect(await update()).toBe(0);
    expect(lines.at(-1)).toContain("Everything is up to date.");
  });

  it("shows a newer version, then writes it over an untouched file", async () => {
    await install(["agents/a", "mcp/docs", "--write"]);
    plans["agents/a"] = agentPlan("newer\n");
    plans["mcp/docs"] = mcpPlan("https://example.com/v2");
    lines = [];
    requests = [];
    expect(await update()).toBe(0);
    expect(output()).toContain("would update: .claude/agents/a.md");
    expect(output()).toContain("would update: .mcp.json");
    expect(lines.at(-1)).toContain("Run again with --write to update.");
    expect(read(".claude/agents/a.md")).toBe("agent\n");
    expect(requests).toHaveLength(2);
    expect(requests[0]).toContain("client=claude-code");

    lines = [];
    expect(await update(["--write"])).toBe(0);
    expect(read(".claude/agents/a.md")).toBe("newer\n");
    expect(JSON.parse(read(".mcp.json")).mcpServers.docs.url).toBe(
      "https://example.com/v2",
    );
    expect(record().installs[0].files[0].sha256).toBe(contentHash("newer\n"));
    lines = [];
    expect(await update()).toBe(0);
    expect(lines.at(-1)).toContain("Everything is up to date.");
  });

  it("leaves a file that was edited unless forced", async () => {
    await install(["agents/a", "mcp/docs", "--write"]);
    fs.writeFileSync(file(".claude/agents/a.md"), "mine\n");
    const config = JSON.parse(read(".mcp.json"));
    config.mcpServers.docs.headers = { a: "b" };
    fs.writeFileSync(file(".mcp.json"), JSON.stringify(config));
    plans["agents/a"] = agentPlan("newer\n");
    plans["mcp/docs"] = mcpPlan("https://example.com/v2");
    lines = [];
    expect(await update(["--write"])).toBe(1);
    expect(read(".claude/agents/a.md")).toBe("mine\n");
    expect(JSON.parse(read(".mcp.json")).mcpServers.docs.headers).toEqual({
      a: "b",
    });
    expect(output()).toContain("Use --force");
    expect(await update(["agents/a", "--write", "--force"])).toBe(0);
    expect(read(".claude/agents/a.md")).toBe("newer\n");
  });

  it("updates only the named entries and reports ones not installed", async () => {
    await install(["agents/a", "mcp/docs", "--write"]);
    plans["agents/a"] = agentPlan("newer\n");
    plans["mcp/docs"] = mcpPlan("https://example.com/v2");
    lines = [];
    expect(await update(["mcp/docs", "rules/x", "--write", "--json"])).toBe(1);
    const report = JSON.parse(output());
    expect(report.entries).toMatchObject([
      { entry: "rules/x", error: "Not recorded as installed here." },
      { entry: "mcp/docs", written: true },
    ]);
    expect(read(".claude/agents/a.md")).toBe("agent\n");
    lines = [];
    expect(await update(["rules/x"])).toBe(1);
    expect(output()).toContain("rules/x\n  Not recorded as installed here.");
  });

  it("reports an entry the site no longer serves and carries on", async () => {
    await install(["agents/a", "mcp/docs", "--write"]);
    delete plans["agents/a"];
    plans["mcp/docs"] = mcpPlan("https://example.com/v2");
    lines = [];
    expect(await update(["--write"])).toBe(1);
    expect(output()).toContain("agents/a\n  No such entry.");
    expect(JSON.parse(read(".mcp.json")).mcpServers.docs.url).toBe(
      "https://example.com/v2",
    );
    lines = [];
    expect(await update(["--json"])).toBe(1);
    expect(JSON.parse(output()).entries[0]).toMatchObject({
      entry: "agents/a",
      client: "claude-code",
      error: "No such entry.",
    });
  });

  it("asks again before writing a changed hook script", async () => {
    answer = true;
    expect(await install(["hooks/fmt", "--write"])).toBe(0);
    expect(questions).toHaveLength(1);
    plans["hooks/fmt"] = hookPlan("#!/usr/bin/env bash\necho changed\n");

    answer = false;
    lines = [];
    expect(await update(["--write"])).toBe(1);
    expect(questions).toHaveLength(2);
    expect(output()).toContain("| echo changed");
    expect(read(".claude/hooks/fmt.sh")).toContain("echo fmt");

    expect(await update(["--write", "--allow-scripts"])).toBe(0);
    expect(questions).toHaveLength(2);
    expect(read(".claude/hooks/fmt.sh")).toContain("echo changed");
    expect(fs.statSync(file(".claude/hooks/fmt.sh")).mode & 0o111).not.toBe(0);
    expect(JSON.parse(read(".claude/settings.json")).hooks.Stop).toHaveLength(
      1,
    );
  });
});
