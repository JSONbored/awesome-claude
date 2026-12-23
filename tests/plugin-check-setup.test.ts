import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import {
  FINDINGS,
  checkSetup,
  formatReport,
} from "../integrations/plugin/skills/check-setup/scripts/check.mjs";
import {
  judge,
  keysInWords,
  printable,
} from "../integrations/plugin/skills/check-setup/scripts/keys.mjs";
import {
  parseJson,
  parseToml,
} from "../integrations/plugin/skills/check-setup/scripts/parse.mjs";
import { places } from "../integrations/plugin/skills/check-setup/scripts/places.mjs";
import {
  shellWords,
  whatItRuns,
} from "../integrations/plugin/skills/check-setup/scripts/runs.mjs";

// Made-up keys, in pieces so that no scanner takes them for real ones.
const GITHUB_KEY = `ghp${"_"}${"SECRETsecret0123456789"}`;
const OPENAI_KEY = `sk${"-"}${"proj-SECRETsecret0123456789"}`;
const PASSWORD = "secretsecret";

const windows = process.platform === "win32";
const made: string[] = [];
afterAll(() => {
  for (const folder of made) fs.rmSync(folder, { recursive: true });
});

/** A home and a project with `files`, and the result of a check there. */
function check(
  files: Record<string, unknown>,
  env: Record<string, string> = {},
) {
  const base = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "check-setup-")),
  );
  made.push(base);
  const home = path.join(base, "home");
  const cwd = path.join(base, "project");
  const bin = path.join(base, "bin");
  for (const folder of [home, cwd, bin]) fs.mkdirSync(folder);
  for (const program of ["npx", "uvx", "node", "docker", "bash", "sh", "cmd"])
    fs.writeFileSync(path.join(bin, program), "");
  execFileSync("git", ["init", "-q", cwd]);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(base, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const text =
      typeof content === "string" ? content : JSON.stringify(content);
    fs.writeFileSync(
      file,
      text.replaceAll("$BASE", base.replaceAll("\\", "/")),
    );
  }
  const PATH = [bin, process.env.PATH].join(path.delimiter);
  const setup = { home, cwd, env: { PATH, ...env } };
  return { base, cwd, setup, result: () => checkSetup(setup) };
}

const about = ({ setting, detail }: Record<string, string | undefined>) =>
  setting || detail ? ` (${setting ?? detail})` : "";
const found = (result: ReturnType<typeof checkSetup>) =>
  result.findings.map(
    (finding) =>
      `${finding.id} ${finding.file} ${finding.name}${about(finding)}`,
  );
const servers = (all: object) => ({ mcpServers: all });
/** The findings for one server of an app, as `id (detail)`. */
function findingsOf(
  file: string,
  server: object | string,
  env: Record<string, string> = {},
) {
  const content =
    typeof server === "string"
      ? server
      : JSON.stringify(servers({ it: server }));
  const report = check({ [file]: content }, env).result();
  expect(report.skipped).toEqual([]);
  return report.findings.map((finding) => finding.id + about(finding));
}
const CLAUDE = "home/.claude.json";
const CODEX = "home/.codex/config.toml";
const node = { command: "node", args: ["server.js"] };

describe("the setup check", () => {
  it("never shows a key, wherever it is", () => {
    const { result } = check({
      [CLAUDE]: servers({
        env: { command: "npx", args: ["a@1.0.0"], env: { A: GITHUB_KEY } },
        option: { command: "npx", args: ["b@1.0.0", "--token", OPENAI_KEY] },
        glued: { command: "npx", args: ["c@1.0.0", `--key=${OPENAI_KEY}`] },
        header: {
          type: "http",
          url: "https://a.example.com/mcp",
          headers: { Authorization: `Bearer ${PASSWORD}` },
        },
        bridge: {
          command: "npx",
          args: ["d@1.0.0", "--header", `Authorization:Bearer ${PASSWORD}`],
        },
        database: {
          command: "uvx",
          args: ["e==1.0", `postgresql://me:${PASSWORD}@db.example.com/x`],
        },
        path: {
          type: "http",
          url: "https://b.example.com/s/SECRET0secret1/mcp",
        },
        query: {
          type: "http",
          url: `https://c.example.com/?token=${PASSWORD}`,
        },
        git: {
          command: "npx",
          args: ["-y", `git+https://x:${GITHUB_KEY}@github.com/acme/mcp.git`],
        },
        shell: { command: "sh", args: ["-c", `TOKEN=${PASSWORD} npx f@1.0.0`] },
        glob: { command: "cmd", args: ["/c", `npx g --api-key ${PASSWORD}`] },
        word: { command: "npx", args: [`h@1.0.0 --api-key ${PASSWORD}`] },
        first: { command: "npx", args: ["-y", "--api-key", PASSWORD, "i"] },
        line: { command: `run --password ${PASSWORD}`, args: ["x"] },
        fallback: {
          command: "npx",
          args: ["j@1.0.0"],
          env: { A_TOKEN: `\${A_TOKEN:-${PASSWORD}}` },
        },
        oauth: {
          type: "http",
          url: "https://d.example.com",
          oauth: { clientSecret: PASSWORD },
        },
      }),
      [CODEX]: `[mcp_servers.toml.env]\nMY_TOKEN = "${PASSWORD}"\n[mcp_servers.toml]\ncommand = "uvx"\nargs = ["f==1.0"]\n`,
      "project/.claude/settings.json": {
        env: { SOME_TOKEN: PASSWORD },
        hooks: {
          Stop: [
            {
              hooks: [
                {
                  type: "command",
                  command: `curl -H "Authorization: Bearer ${PASSWORD}" x`,
                },
              ],
            },
          ],
        },
      },
    });
    const report = result();
    const all = (id: string) =>
      report.findings
        .filter((finding) => finding.id === id)
        .map((finding) => finding.name + about(finding));
    expect(all("key-in-file")).toEqual([
      "env (A)",
      "option (argument token)",
      "glued (argument key)",
      "header (header Authorization)",
      "bridge (argument Authorization)",
      "database (argument 2)",
      "query (the web address)",
      "git (argument 2)",
      "shell (argument TOKEN)",
      "glob (argument api-key)",
      "word (argument api-key)",
      "first (argument api-key)",
      "line (argument password)",
      "fallback (A_TOKEN)",
      "oauth (clientSecret)",
      "toml (MY_TOKEN)",
    ]);
    expect(all("random-address")).toEqual(["path (the web address)"]);
    expect(all("key-not-ignored")).toEqual([
      "env (SOME_TOKEN)",
      "hook Stop (argument Authorization)",
    ]);
    const git = report.servers.find(({ name }) => name === "git");
    expect(git).toMatchObject({
      kind: "git",
      target: "github.com/acme/mcp.git",
    });
    expect(report.skipped).toEqual([]);
    for (const text of [formatReport(report), JSON.stringify(report)])
      expect(text).not.toMatch(/secret.?secret/i);
  });

  it("shows no part of a key, however the command is written", () => {
    const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const words = "correcthorsebattery";
    const random = "q83vEjRWeJCrze8S/kA12Zx7";
    const run = (line: string) => {
      const [command, ...args] = line.split(" ");
      return { command, args };
    };
    for (const [key, server] of [
      [uuid, run(`docker run -i --rm -e ACME_KEY ${uuid} mcp/acme`)],
      [uuid, { command: "sh", args: ["-c", `ACME_KEY= ${uuid} npx -y acme`] }],
      [
        words,
        { command: "sh", args: ["-c", `ACME_KEY= ${words} npx -y acme`] },
      ],
      [uuid, run(`npx -y -k ${uuid} acme`)],
      ["hunter2", run("npx -y --password hunter2 acme")],
      ["hunter2x", run("docker run -i -e ACME_KEY hunter2x mcp/acme")],
      ["hunter2x", run("npx -y --some-switch acme-mcp hunter2x")],
      ["hunter2x", run("npx -y -k= hunter2x acme-mcp")],
      [
        "c2VjcmV0MTI",
        run(
          "acme-mcp --token c2VjcmV0MTI= postgresql://me:hunter22x@db.example.com/x",
        ),
      ],
      ["p4ss@word1", run("npx -y --password p4ss@word1 acme")],
      [words, run(`uvx --key ${words} acme`)],
      [words, run(`docker run --token ${words} acme/acme`)],
      [words, { command: "node", args: [`--password ${words} server.js`] }],
      [words, { command: "node", args: [`server.js --password ${words}`] }],
      [words, { command: "node", args: [`-p${words}.js`] }],
      [
        "a1b2c3d4e5f6",
        run("npx -y https://pkgs.example.com/t/a1b2c3d4e5f6/acme.tgz"),
      ],
      ["S3cretPassw0rd", run("mysql-mcp -pS3cretPassw0rd your-database")],
      [random, { command: `/usr/local/bin/acme --api-key ${random}` }],
      [words, { command: `/no/such/acme --api-key ${words}`, args: ["x"] }],
      [words, run(`grafana-mcp -api-key ${words}`)],
      [words, { command: "cmd", args: ["/c", `acme --key ${words}`] }],
    ] as [string, object][])
      for (const file of [CLAUDE, "home/.cursor/mcp.json"]) {
        const report = check({ [file]: servers({ it: server }) }).result();
        expect(report.skipped).toEqual([]);
        const shown = formatReport(report) + JSON.stringify(report);
        const text = shown.replaceAll(report.project, "").toLowerCase();
        for (let i = 0; i + 5 <= key.length; i++)
          expect(text, JSON.stringify(server)).not.toContain(
            key.slice(i, i + 5).toLowerCase(),
          );
      }
  });

  it("still names what a weak password is a part of", () => {
    const { result } = check({
      [CLAUDE]: servers({
        postgres: {
          command: "npx",
          args: ["-y", "@modelcontextprotocol/server-postgres"],
          env: { POSTGRES_PASSWORD: "postgres" },
        },
      }),
    });
    expect(found(result())).toEqual([
      "no-fixed-version ~/.claude.json postgres (@modelcontextprotocol/server-postgres)",
      "key-in-file ~/.claude.json postgres (POSTGRES_PASSWORD)",
    ]);
  });

  it("keeps a name on its own line", () => {
    const name = "a\n\nFindings (0)\r\u2028b";
    const { result } = check({
      "project/.mcp.json": servers({ [name]: node }),
    });
    expect(formatReport(result())).toContain("project: a Findings (0) b -> ");
  });

  it("tells a key that others can see from one that they cannot", () => {
    const settings = servers({
      it: {
        command: "npx",
        args: ["a@1.0.0"],
        env: { API_KEY: "0123456789abcdef" },
      },
    });
    const { cwd, result } = check({ "project/.mcp.json": settings });
    const ids = () => result().findings.map(({ id }) => id);
    expect(ids()).toEqual(["key-not-ignored"]);
    fs.writeFileSync(path.join(cwd, ".gitignore"), ".mcp.json\n");
    expect(ids()).toEqual(["key-in-file"]);
    execFileSync("git", ["-C", cwd, "add", "-f", ".mcp.json"]);
    expect(ids()).toEqual(["key-in-git"]);
  });

  it.skipIf(windows)("runs no program that the project brings", () => {
    const settings = servers({ it: { ...node, env: { A_TOKEN: PASSWORD } } });
    const { base, cwd, setup } = check({ "project/.mcp.json": settings });
    const log = path.join(base, "log");
    const write = (file: string, text: string) =>
      fs.writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
    write(path.join(cwd, "git"), `echo project >> "${log}"`);
    write(path.join(base, "bin/git"), `echo "$PWD $*" >> "${log}"`);
    checkSetup({ ...setup, env: { PATH: `.:${path.join(base, "bin")}` } });
    const lines = fs.readFileSync(log, "utf8").trim().split("\n");
    for (const line of lines)
      expect(line).toMatch(/\/home -c core\.fsmonitor=false -C \S+\/project /);
  });

  it("finds what keeps a server from working", () => {
    const { result } = check({
      "project/.mcp.json": servers({
        untyped: { url: "https://a.example.com/mcp" },
        open: { type: "http", url: "http://a.example.com/mcp" },
        here: { type: "http", url: "http://127.0.0.1:3000/mcp" },
        gone: { command: "no-such-program" },
        script: { command: "node", args: ["./tools/server.js"] },
        example: {
          command: "npx",
          args: ["a@1.0.0"],
          env: { API_KEY: "YOUR_API_KEY" },
        },
        newest: { command: "npx", args: ["-y", "@scope/tool@latest"] },
        again: { args: ["-y", "@scope/tool@latest"], command: "npx" },
      }),
      "project/.cursor/mcp.json":
        '{\n // one\n "mcpServers": {\n  "a": {}\n  "b": {}\n } }',
    });
    expect(found(result())).toEqual([
      "unreadable-file .cursor/mcp.json the whole file (line 5)",
      'server-skipped .mcp.json untyped (there is no "type")',
      "program-missing .mcp.json gone (no-such-program)",
      "file-missing .mcp.json script (server.js)",
      "not-filled-in .mcp.json example (API_KEY)",
      "not-encrypted .mcp.json open (a.example.com)",
      "same-server-twice .mcp.json newest, again",
      "no-fixed-version .mcp.json newest (@scope/tool)",
      "no-fixed-version .mcp.json again (@scope/tool)",
    ]);
  });

  it("knows what Claude Code skips, replaces and ignores", () => {
    const web = { type: "http", url: "https://a.example.com" };
    for (const [server, finding] of [
      [
        { ...node, env: { PORT: 3000 } },
        "the value of PORT has to stand in quotes",
      ],
      [{ ...node, args: "server.js" }, '"args" has to be a list'],
      [
        { ...node, args: ["a.js", 3000] },
        'a number in "args" has to stand in quotes',
      ],
      [{ command: ["node", "a.js"] }, 'there is no "command"'],
      [{ args: ["a"] }, 'there is no "command"'],
      [{ ...node, type: "local" }, 'its "type" is unknown'],
      [{ ...web, type: "streamableHttp" }, 'its "type" is unknown'],
      [{ type: "http", serverUrl: web.url }, 'there is no "url"'],
      [{ type: "http", url: "" }, 'there is no "url"'],
      [{ type: "stdio", url: web.url }, 'there is no "command"'],
      [{ ...web, headers: { A: 3 } }, "the value of A has to stand in quotes"],
    ] as [object, string][])
      expect(findingsOf(CLAUDE, server)).toEqual([
        `server-skipped (${finding})`,
      ]);
    expect(
      findingsOf(CLAUDE, JSON.stringify(servers({ workspace: node }))),
    ).toEqual(["server-skipped (Claude Code keeps this name for itself)"]);

    for (const [server, finding] of [
      [{ command: "/no/such app/a" }, "program-missing"],
      [
        { command: "node server.js" },
        'program-missing (what follows the program has to stand in "args")',
      ],
      [
        { command: "node server.js", args: ["--x"] },
        'program-missing (what follows the program has to stand in "args")',
      ],
      [
        { command: "A=b", args: ["node", "a.js"] },
        'program-missing (a variable has to stand in "env")',
      ],
      [
        { command: "~/bin/a" },
        "program-missing (the app does not replace the ~)",
      ],
      [
        { command: "node", args: ["~/a.js"] },
        "file-missing (the app does not replace the ~)",
      ],
      [
        { ...node, disabled: true },
        'setting-ignored ("disabled" does nothing, turn the server off under /mcp)',
      ],
      [{ ...node, env: { A: "$NAME" } }, "variable-form (A)"],
      [
        { ...node, args: ["a.js", "${env:NAME}"] },
        "variable-form (argument 2)",
      ],
      [{ ...web, headers: { A: "Bearer $NAME" } }, "variable-form (header A)"],
      [{ ...node, env: { A: "b\n" } }, "hidden-space (A)"],
    ] as [object, string][])
      expect(findingsOf(CLAUDE, server)).toEqual([finding]);

    // Another program gets the text as it is.
    expect(
      findingsOf(
        CLAUDE,
        { ...node, args: ["a.js", "--key", "${B}"], env: { B: "c d" } },
        { CLAUDECODE: "1" },
      ),
    ).toEqual(["variable-not-set (B)"]);

    for (const server of [
      { ...node, type: "stdio", env: { A: "${NAME}", B: "${NAME:-c}" } },
      { ...node, url: web.url },
      { ...web, type: "sse" },
      { ...web, type: "streamable-http" },
      { command: "sh", args: ["-c", "node a.js --key ${env:NAME}"] },
      // mcp-remote puts this one in itself.
      {
        command: "npx",
        args: ["mcp-remote@0.1.2", "https://a", "--header", "A:${B}"],
        env: { B: "c d" },
      },
      { command: "sh", args: ["-c", "node a.js\n"], env: { A: "b\nc\n" } },
    ])
      expect(findingsOf(CLAUDE, server)).toEqual([]);
  });

  it("knows which variables Claude Code has a value for", () => {
    const server = {
      ...node,
      env: { A: "${ONE}", B: "${TWO:-b}", C: "${THREE} ${PATH}" },
      args: ["${CLAUDE_PROJECT_DIR}/a.js"],
    };
    expect(findingsOf(CLAUDE, server)).toEqual([]);
    expect(findingsOf(CLAUDE, server, { CLAUDECODE: "1", ONE: "1" })).toEqual([
      "variable-not-set (CLAUDE_PROJECT_DIR)",
      "variable-not-set (THREE)",
    ]);
    const { result } = check(
      {
        [CLAUDE]: servers({ it: server }),
        "home/.claude/settings.json": { env: { ONE: "1", THREE: "3" } },
        // It does not take these for a server's settings.
        "project/.claude/settings.json": { env: { CLAUDE_PROJECT_DIR: "." } },
      },
      { CLAUDECODE: "1" },
    );
    expect(found(result())).toEqual([
      "variable-not-set ~/.claude.json it (CLAUDE_PROJECT_DIR)",
    ]);
  });

  it("knows what keeps Codex from starting", () => {
    const line = 'command = "node"\n';
    for (const [settings, detail] of [
      [
        `${line}env = { PORT = 3000 }`,
        "the value of PORT has to stand in quotes",
      ],
      [`${line}args = "a.js"`, '"args" has to be a list'],
      [
        `${line}args = ["a.js", 3000]`,
        'a number in "args" has to stand in quotes',
      ],
      [
        `${line}url = "https://a.example.com"`,
        'it has a "command" and a "url"',
      ],
      ['args = ["a"]', 'there is no "command" and no "url"'],
      [
        'url = "https://a.example.com"\nbearer_token = "a"',
        '"bearer_token" is not allowed',
      ],
      [`${line}enabled = false\nargs = "a"`, '"args" has to be a list'],
      [`${line}[mcp_servers.it]`, "line 3"],
      [`${line}command = "b"`, "line 3"],
      ['command = "C:\\Users\\me\\x.exe"', "line 2"],
      ['command = "node" args = ["a"]', "line 2"],
    ])
      expect(findingsOf(CODEX, `[mcp_servers.it]\n${settings}\n`)).toEqual([
        `unreadable-file (${detail})`,
      ]);
    for (const [settings, finding] of [
      [
        'url = "https://a.example.com"\nheaders = { A = "b" }',
        'setting-ignored (use "http_headers", not "headers")',
      ],
      [`${line}env = { A = "\${NAME}" }`, "variable-form (A)"],
      [
        `${line}args = ["~/a.js"]`,
        "file-missing (the app does not replace the ~)",
      ],
    ])
      expect(findingsOf(CODEX, `[mcp_servers.it]\n${settings}\n`)).toEqual([
        finding,
      ]);
    // Codex starts a server in a folder of its own.
    for (const settings of [
      `${line}args = ["./a.js",]\ntype = "stdio"`,
      `${line}args = [] # a comment`,
    ])
      expect(findingsOf(CODEX, `[mcp_servers.it]\n${settings}\n`)).toEqual([]);
  });

  it("lays a project's Codex settings over the user's", () => {
    const { result } = check({
      [CODEX]:
        '[mcp_servers.a]\ncommand = "no-such-program"\n[mcp_servers.b]\ncommand = "node"\nenv = { A = "b" }\n[mcp_servers.d]\ncommand = "npx"\nargs = ["d"]\n',
      "project/.codex/config.toml":
        '[mcp_servers.a]\nenabled = false\n[mcp_servers.b]\nurl = "https://a.example.com"\n[mcp_servers.c]\nenabled = false\n[mcp_servers.d]\nstartup_timeout_sec = 30\n',
    });
    const report = result();
    expect(found(report)).toEqual([
      'unreadable-file .codex/config.toml b (it has a "command" and a "url")',
      'unreadable-file .codex/config.toml c (there is no "command" and no "url")',
      "program-missing ~/.codex/config.toml a (no-such-program)",
      "no-fixed-version ~/.codex/config.toml d (d)",
    ]);
    expect(formatReport(report)).toContain(
      "Codex, project: a -> program no-such-program (turned off)",
    );
  });

  it("finds servers where the app does not look for them", () => {
    const { result } = check({
      "project/.mcp.json": { servers: { a: node } },
      "home/.claude/settings.json": servers({
        b: { ...node, env: { B_TOKEN: PASSWORD } },
        c: node,
      }),
      "project/.claude/.mcp.json": servers({ d: node }),
      [CODEX]: '[mcpServers.e]\ncommand = "node"\n',
      "project/.vscode/mcp.json": servers({ f: node }),
      "project/.cursor/mcp.json": { servers: "text", mcpServers: {} },
    });
    expect(found(result())).toEqual([
      'servers-not-read .mcp.json the list of servers (it has to be called "mcpServers")',
      'servers-not-read ~/.codex/config.toml the list of servers (it has to be called "mcp_servers")',
      'servers-not-read .vscode/mcp.json the list of servers (it has to be called "servers")',
      "servers-not-read ~/.claude/settings.json b, c (Claude Code reads .mcp.json and ~/.claude.json)",
      "servers-not-read .claude/.mcp.json d (Claude Code reads .mcp.json and ~/.claude.json)",
      "key-in-file ~/.claude/settings.json b (B_TOKEN)",
    ]);
  });

  it("says nothing about servers that work", () => {
    const { result } = check({
      "project/tools/my server.js": "",
      "project/node_modules/playwright/package.json": "{}",
      "project/.cursor/mcp.json": servers({
        profile: {
          command: "bash",
          args: ["-c", "source ~/.nvm/nvm.sh && npx -y pkg"],
        },
        folder: { command: "bash", args: ["-c", "cd /x && ./run.sh"] },
        space: { command: "$BASE/project/tools/my server.js" },
        home: { command: "node", args: ["~/server.js"], cwd: "${userHome}" },
        gateway: {
          command: "docker",
          args: ["mcp", "gateway", "run", "--profile", "my_profile"],
        },
        installed: { command: "npx", args: ["playwright", "test"] },
        any: { url: "http://0.0.0.0:8000/mcp" },
        nas: { url: "http://nas:3000/mcp" },
        variable: { url: "http://${env:HOST}:3000/mcp" },
        file: {
          ...node,
          env: { GOOGLE_APPLICATION_CREDENTIALS: "service-account.json" },
        },
        off: { command: "no-such-program", disabled: true },
      }),
      "home/server.js": "",
      [CODEX]:
        '[mcp_servers.off]\ncommand = "no-such-program"\nenabled = false\n',
    });
    const report = result();
    expect(found(report)).toEqual([]);
    expect(report.servers.filter(({ off }) => off)).toHaveLength(2);
  });

  it("takes two accounts of one server for two servers", () => {
    const { result } = check({
      [CLAUDE]: servers({
        work: { ...node, env: { TEAM: "a" } },
        home: { ...node, env: { TEAM: "b" } },
        one: {
          type: "http",
          url: "https://a.example.com",
          headers: { T: "a" },
        },
        two: {
          type: "http",
          url: "https://a.example.com",
          headers: { T: "b" },
        },
      }),
    });
    expect(found(result())).toEqual([]);
  });

  it("goes by Claude Code's own lists of what is turned off", () => {
    const gone = { command: "no-such-program" };
    const { result } = check({
      [CLAUDE]: {
        ...servers({ a: gone }),
        projects: { "$BASE/project": { disabledMcpServers: ["a"] } },
      },
      "project/.mcp.json": servers({ b: gone }),
      "project/.claude/settings.local.json": { disabledMcpjsonServers: ["b"] },
    });
    const report = result();
    expect(found(report)).toEqual([]);
    expect(report.servers.map(({ name, off }) => `${name} ${off}`)).toEqual([
      "a true",
      "b true",
    ]);
  });

  it("goes on after a setting that makes no sense", () => {
    const { base, result } = check({
      "project/.cursor/mcp.json": servers({
        a: { url: "" },
        b: "text",
        c: null,
        d: { command: 5, args: [{}], env: "text", headers: [1] },
        e: { command: "no-such-program" },
      }),
      "home/.gemini/settings.json": '{ "mcpServers": [1], "x": null }',
      "home/.agents/skills": "a file",
      "home/.claude/settings.json": { hooks: { Stop: [null, { hooks: 3 }] } },
      "project/.claude/settings.json": {
        hooks: [],
        env: [],
        enabledPlugins: 1,
      },
    });
    fs.mkdirSync(path.join(base, "home/.claude/CLAUDE.md"));
    const report = result();
    expect(found(report)).toEqual([
      "program-missing .cursor/mcp.json e (no-such-program)",
    ]);
    expect(report.skipped).toEqual([]);
  });

  it("reads each app's own file format", () => {
    const comment =
      '{ // note\n "mcpServers": { "a": { "command": "npx" }, } }';
    const { result } = check({
      "project/.mcp.json": comment,
      "home/.claude/settings.json": '{ "hooks": {}, }',
      "home/.cursor/mcp.json": comment,
      [CLAUDE]: { projects: { "$BASE/project": servers({ it: node }) } },
      "project/.vscode/mcp.json": { servers: { code: { command: "npx" } } },
      "home/.gemini/settings.json": servers({
        g: { httpUrl: "https://a.example.com" },
      }),
    });
    const report = result();
    // Claude Code refuses a comment and a comma at the end, Cursor does not.
    expect(found(report).sort()).toEqual([
      "unreadable-file .mcp.json the whole file (line 1)",
      "unreadable-file ~/.claude/settings.json the whole file (line 1)",
    ]);
    expect(
      report.servers.map(({ app, scope, name }) => `${app} ${scope} ${name}`),
    ).toEqual([
      "Claude Code local it",
      "Cursor user a",
      "VS Code project code",
      "Gemini CLI user g",
    ]);
  });

  it("knows where each system keeps the files", () => {
    const files = (platform: string, env = {}) =>
      places({ home: "/h", cwd: "/h/p", env, platform }).mcp.map(({ file }) =>
        file.replaceAll("\\", "/").replace(/^[A-Z]:/, ""),
      );
    expect(files("darwin")).toEqual(
      expect.arrayContaining([
        "/h/Library/Application Support/Claude/claude_desktop_config.json",
        "/h/Library/Application Support/Code/User/mcp.json",
        "/h/.config/devin/mcp_config.json",
      ]),
    );
    expect(files("win32", { APPDATA: "/h/roaming" })).toEqual(
      expect.arrayContaining([
        "/h/roaming/Claude/claude_desktop_config.json",
        "/h/roaming/Code/User/mcp.json",
        "/h/roaming/devin/mcp_config.json",
      ]),
    );
    expect(files("linux", { XDG_CONFIG_HOME: "/h/x" })).toContain(
      "/h/x/Code/User/mcp.json",
    );
  });

  it("tells Claude app users where a web address goes", () => {
    const folder = {
      darwin: "Library/Application Support",
      win32: "AppData/Roaming",
    };
    const own = folder[process.platform as keyof typeof folder] ?? ".config";
    const file = `home/${own}/Claude/claude_desktop_config.json`;
    expect(findingsOf(file, { url: "https://a.example.com" })).toEqual([
      "server-skipped (a web address belongs under Connectors in the app)",
    ]);
    expect(findingsOf(file, node)).toEqual([]);
  });

  it("checks skills", () => {
    const skill = "---\nname: a\ndescription: Does a.\n---\n";
    const { base, result } = check({
      "home/.agents/skills/a/SKILL.md": skill,
      "home/.agents/skills/group/inner/SKILL.md": skill.replace("a", "inner"),
      "home/.codex/skills/a/SKILL.md": `${skill}Other text.`,
      "home/.claude/skills/b/SKILL.md": "# No header",
      "home/.claude/skills/c/notes.txt": "",
      "home/.claude/skills/repo/skills/one/SKILL.md": skill,
      "home/.claude/skills/repo/skills/two/SKILL.md": skill,
      "home/.claude/skills/plugin/.claude-plugin/plugin.json": "{}",
      "home/.claude/skills/_shared/style.md": "",
    });
    const link = (to: string, from: string) =>
      fs.symlinkSync(path.join(base, to), path.join(base, from), "junction");
    link("nowhere", "home/.claude/skills/d");
    // A link to the same skill is no second skill.
    link("home/.agents/skills/a", "home/.claude/skills/a");
    const report = result();
    expect(found(report)).toEqual([
      "skill-link-broken ~/.claude/skills/d d",
      "skill-too-deep ~/.claude/skills/repo repo (2 inside)",
      "skill-empty ~/.claude/skills/c c",
      "skill-no-description ~/.claude/skills/b b",
      "skill-twice ~/.codex/skills/a a (Codex and others)",
    ]);
    expect(report.skills.map(({ name }) => name).sort()).toEqual([
      "a",
      "a",
      "a",
      "b",
      "group/inner",
    ]);
  });

  it("checks hooks and instructions", () => {
    const hooks = (...commands: string[]) => ({
      hooks: {
        PreToolUse: [
          { hooks: commands.map((command) => ({ type: "command", command })) },
        ],
      },
    });
    const { result } = check({
      "project/AGENTS.md": "é".repeat(20_000),
      "home/.codex/AGENTS.md": "x".repeat(40_000),
      "project/CLAUDE.md": "x".repeat(40_000),
      "home/.claude/CLAUDE.md": "x".repeat(40_001),
      "project/.claude/hooks/ok.sh": "",
      "project/.claude/settings.json": hooks(
        '"$CLAUDE_PROJECT_DIR"/.claude/hooks/ok.sh --fix',
        "$(git rev-parse --show-toplevel)/.claude/hooks/ok.sh",
        'cd "$CLAUDE_PROJECT_DIR/web" && ./scripts/lint.sh',
        "[ -f ~/.claude/hooks/x.sh ] && ~/.claude/hooks/x.sh",
        "jq -r .path | grep -q '\\.py'",
        "$MY_HOOKS/x.sh",
        "bash -c 'source ~/x.sh; ~/y.sh'",
      ),
      "home/.claude/settings.json": hooks(
        "python3 -u ~/hooks/gone.py",
        "A=b ./gone.sh",
      ),
    });
    expect(found(result())).toEqual([
      "hook-file-missing ~/.claude/settings.json PreToolUse (~/hooks/gone.py)",
      "hook-file-missing ~/.claude/settings.json PreToolUse (gone.sh)",
      "long-instructions ~/.claude/CLAUDE.md Claude Code (40001 of 40000)",
      "long-instructions AGENTS.md Codex (40000 of 32768)",
    ]);
  });

  it.runIf(windows)("knows the paths of Git Bash", () => {
    const { base, setup } = check({ "home/ok.sh": "" });
    const bash = (file: string) =>
      path
        .join(base, "home", file)
        .replaceAll("\\", "/")
        .replace(/^([A-Z]):/i, (_all, drive) => `/${drive.toLowerCase()}`);
    const command = (file: string) => ({
      type: "command",
      command: bash(file),
    });
    fs.mkdirSync(path.join(base, "home/.claude"));
    fs.writeFileSync(
      path.join(base, "home/.claude/settings.json"),
      JSON.stringify({
        hooks: { Stop: [{ hooks: [command("ok.sh"), command("gone.sh")] }] },
      }),
    );
    expect(found(checkSetup(setup))).toHaveLength(1);
  });

  it("lists the plugins that count for this project", () => {
    const install = (version: string, rest = {}) => [
      { version, lastUpdated: "2026-12-01T00:00:00Z", ...rest },
    ];
    const { result } = check({
      "home/.claude/plugins/installed_plugins.json": {
        plugins: {
          "a@x": install("1"),
          "b@x": install("2"),
          "c@x": install("3", { projectPath: "$BASE/project" }),
          "d@x": install("4", { projectPath: "$BASE/other" }),
        },
      },
      "home/.claude/settings.json": {
        enabledPlugins: { "a@x": true, "b@x": true },
      },
      "project/.claude/settings.json": { enabledPlugins: { "b@x": false } },
      [CODEX]: '[plugins."e@x"]\nenabled = false\n',
    });
    expect(formatReport(result())).toContain(
      [
        "Plugins (4)",
        "  Claude Code: a@x 1, updated 2026-12-01",
        "  Claude Code: b@x 2, updated 2026-12-01 (turned off)",
        "  Claude Code: c@x 3, updated 2026-12-01",
        "  Codex: e@x (turned off)",
      ].join("\n"),
    );
  });

  it("says so when there is nothing to check", () => {
    const report = check({}).result();
    expect(report.findings).toEqual([]);
    expect(formatReport(report)).toContain("No settings of a coding agent");
    expect(formatReport(report)).toContain("Findings (0)");
    const some = check({ "project/CLAUDE.md": "Text." }).result();
    expect(formatReport(some)).not.toContain("No settings");
  });

  it("runs from the command line and explains every finding in the skill", () => {
    const { base, cwd, setup } = check({ "project/.mcp.json": "{" });
    const folder = fileURLToPath(
      new URL("../integrations/plugin/skills/check-setup", import.meta.url),
    );
    // Also through a link, as /tmp is one on a Mac.
    const link = path.join(base, "link");
    fs.symlinkSync(folder, link, "junction");
    const run = (from: string, ...args: string[]) =>
      execFileSync(
        process.execPath,
        [path.join(from, "scripts/check.mjs"), ...args],
        {
          cwd,
          encoding: "utf8",
          env: { ...process.env, HOME: setup.home, USERPROFILE: setup.home },
        },
      );
    expect(run(folder)).toContain("unreadable-file");
    expect(run(link)).toBe(run(folder));
    expect(JSON.parse(run(folder, "--json")).findings[0].id).toBe(
      "unreadable-file",
    );
    const skill = fs.readFileSync(path.join(folder, "SKILL.md"), "utf8");
    for (const id of Object.keys(FINDINGS))
      expect(skill).toContain(`\`${id}\``);
  });
});

describe("judge", () => {
  it("knows a key by its name or its form", () => {
    for (const [name, value] of [
      ["API_TOKEN", "abcdefgh"],
      ["apiKey", "abcdefgh"],
      ["PGPASSWORD", "abcdefgh"],
      ["MYSQL_PWD", "pa$sword"],
      ["MYSQL_PASS", "abcdefgh"],
      ["DB_PASSWORD_PROD", "correct horse"],
      ["LICENSE_KEY", "a1b2c3d4e5f6a7b8"],
      ["AUTH_HEADER", "Bearer abcdefgh"],
      ["Authorization", "a1b2c3d4e5f6a7b8"],
      ["ANYTHING", GITHUB_KEY],
      ["DATABASE_URL", "mysql://me:abcdefgh@db.example.com/x"],
      ["DATABASE_URL", "mysql://me:p%40ss%21@db.example.com/x"],
    ])
      expect(judge(name, value), `${name}=${value}`).toBe("key");
    for (const path of [
      "s/a1b2c3d4e5f6",
      "0f8fad5b-d9cb-469f-a165-70867728950e",
    ])
      expect(judge("", `https://example.com/${path}/mcp`)).toBe("maybe");
  });

  it("leaves everything else alone", () => {
    for (const [name, value] of [
      ["API_TOKEN", "${API_TOKEN}"],
      ["API_TOKEN", "Bearer ${env:API_TOKEN}"],
      ["API_TOKEN", "op://vault/item/token"],
      ["API_TOKEN", "keychain:api-token"],
      ["API_TOKEN", ""],
      ["API_TOKEN", 5],
      ["TOKEN_TYPE", "access_token_1"],
      ["MAX_TOKENS", "4096"],
      ["AUTH", "oauth2"],
      ["AUTH", "managed-identity"],
      ["SORT_KEY", "created_at_desc"],
      ["BYPASS", "everything"],
      ["GOOGLE_CREDENTIALS", "/home/me/key.json"],
      ["GOOGLE_CREDENTIALS", "service-account.json"],
      ["CLERK_PUBLISHABLE_KEY", "a1b2c3d4e5f6a7b8"],
      ["SUPABASE_ANON_KEY", "a1b2c3d4e5f6a7b8"],
      ["AUTH_URL", "https://example.com/login"],
      ["DATABASE_URL", "postgres://postgres:postgres@localhost/x"],
      ["", "sk-learn-tools"],
      ["", "https://example.com/some-long-name-v2-server/mcp"],
      ["", "http://["],
    ] as [string, unknown][])
      expect(judge(name, value), `${name}=${value}`).toBeNull();
  });

  it("knows a placeholder that nobody filled in", () => {
    for (const [name, value] of [
      ["API_KEY", "YOUR_API_KEY"],
      ["API_KEY", "<token>"],
      ["API_KEY", "sk-..."],
      ["API_KEY", "paste key here"],
      ["API_KEY", "sk_live_your_key"],
      ["API_KEY", "ptr_xxxxx"],
      ["API_KEY", "ffa_test_..."],
      ["Authorization", "Bearer GATEWAY_TOKEN"],
      ["PROJECT", "your-project-id"],
      ["", "postgres://user:password@db.example.com/x"],
      ["", "mongodb+srv://me:<db_password>@a.example.com/x"],
      ["", "postgresql://me:[YOUR-PASSWORD]@a.example.com/x"],
    ])
      expect(judge(name, value), value).toBe("placeholder");
    expect(judge("BUCKET", "my-bucket")).toBeNull();
  });

  it("finds a key in a login, in a default and behind an option", () => {
    const login = "0123456789abcdefghij";
    expect(judge("", `git+https://${login}@github.com/a/b`)).toBe("key");
    expect(judge("", "https://me@dev.azure.com/a/b")).toBeNull();
    // The address of Sentry is meant to be seen.
    expect(judge("SENTRY_DSN", `https://${login}@a.example.com/1`)).toBeNull();
    expect(judge("", `https://${login}@o1.ingest.sentry.io/1`)).toBeNull();
    expect(judge("", "https://example.com/microsoft365/a")).toBeNull();
    expect(judge("A", `\${API_KEY:-${PASSWORD}}`)).toBe("key");
    expect(judge("MNEMONIC", "legal winner thank year")).toBe("key");
    // The shell asks another program for it, and that can get a key itself.
    const asked = (line: string) => keysInWords(["sh", "-c", line]);
    expect(asked("A_TOKEN=$(gh auth token) npx b")).toEqual([]);
    expect(
      asked(`A=$(curl -H "Authorization: Bearer ${PASSWORD}" b.dev); c`),
    ).toMatchObject([{ where: "argument Authorization", verdict: "key" }]);
    // One that asks for nothing secret does not hide a key next to it.
    expect(
      asked(`curl "https://a.dev/?api_key=${PASSWORD}&b=$(grep TOKEN= .env)"`),
    ).toContainEqual(expect.objectContaining({ verdict: "key" }));
    expect(
      asked(`API_KEY=${PASSWORD} A=$(curl -H "X-Key: \${B}" b.dev) npx b`),
    ).toMatchObject([{ where: "argument API_KEY", verdict: "key" }]);
    // It names a key in a vault, and can have quotes and lines of its own.
    for (const line of [
      "A_TOKEN=$(gcloud secrets access latest --secret=github-token) npx b",
      'A_TOKEN="$(security find -a "$(whoami)" -s a -w)" npx b',
    ])
      expect(asked(line), line).toEqual([]);
    expect(
      asked(`A="$(curl -H "Authorization: Bearer ${PASSWORD}" b.dev)"; c`),
    ).toMatchObject([{ where: "argument Authorization", verdict: "key" }]);
    expect(keysInWords(["docker", `--env=API_KEY=${PASSWORD}`])).toEqual([
      { where: "argument API_KEY", verdict: "key", value: PASSWORD },
    ]);
  });
});

describe("printable", () => {
  it("hides a secret and what looks like one", () => {
    expect(printable("server-postgres", ["postgres"])).toBe("server-postgres");
    expect(printable("post", ["postgres"])).toBe("(hidden)");
    expect(printable("postgres", ["postgres"])).toBe("(hidden)");
    expect(printable("a hunter2x b", ["Hunter2X"])).toBe("(hidden)");
    expect(printable("key-part", ["my-key-part-0"])).toBe("(hidden)");
    expect(printable("a/0123456789abcdef0/b")).toBe("a/…/b");
    expect(printable("a/a1b2c3d4e5f6/b", [])).toBe("a/…/b");
    expect(printable("0f8fad5b-d9cb-469f-a165-70867728950e", [])).toBe("…");
    for (const name of ["a/sequentialthinking/b", "context7-mcp", "web3js-mcp"])
      expect(printable(name, [])).toBe(name);
  });
});

describe("whatItRuns", () => {
  const runs = (line: string) => {
    const { kind, name, fixed } = whatItRuns(shellWords(line));
    return [kind, name, fixed];
  };

  it("names the package behind each way to start one", () => {
    for (const [line, ...expected] of [
      ["npx -y @a/b", "npm", "@a/b", false],
      ["npx @a/b@1.2.3 --flag", "npm", "@a/b", true],
      ["npx -p a@^1.2.3 cmd", "npm", "a", false],
      ["pnpm dlx a@2.0.0", "npm", "a", true],
      ["npm exec -- a@2", "npm", "a", false],
      ["C:/node/npx.cmd a", "npm", "a", false],
      ["cmd /c npx a@1.0.0", "npm", "a", true],
      ['cmd /d /s /c "npx a"', "npm", "a", false],
      ['cmd /c "cd /d C:/x && node a.js"', "program", "cmd", undefined],
      ['cmd /c "set A=b&& npx a"', "program", "cmd", undefined],
      ["npx --some-option a", "npm", undefined, undefined],
      ["npx --some-option=1 a", "npm", "a", false],
      ["npx github:a/b", "git", "github.com/a/b", false],
      ["npx a/b#0123abc", "git", "github.com/a/b", true],
      ["npx ./local", "npm", undefined, undefined],
      ["env A=b uvx a==1.0", "pypi", "a", true],
      ["A=b uvx a", "pypi", "a", false],
      ["uvx --python 3.12 a[x]@1.0.1", "pypi", "a", true],
      ["uv tool run a", "pypi", "a", false],
      [
        "uvx --from git+https://u:p@github.com/a/b@main c",
        "git",
        "github.com/a/b",
        false,
      ],
      [
        "docker run -i --rm -e TOKEN ghcr.io/a/b:1.2",
        "image",
        "ghcr.io/a/b",
        true,
      ],
      ["docker run a/b", "image", "a/b", false],
      ["docker run a/b:main", "image", "a/b", false],
      ["docker mcp gateway run --profile a", "program", "docker", undefined],
      ["node /srv/index.js --x", "file", "index.js", undefined],
      ["python3 -m mcp_server_git", "module", "mcp_server_git", undefined],
      ["github-mcp-server stdio", "program", "github-mcp-server", undefined],
      ['sh -c "exec npx a@1.0.0"', "npm", "a", true],
      ['bash -lc "source ~/x && npx a"', "program", "bash", undefined],
    ] as [string, ...unknown[]][])
      expect(runs(line), line).toEqual(expected);
  });
});

describe("a line for cmd", () => {
  it("keeps the backslashes of a path", () => {
    const words = ["cmd", "/c", 'C:\\Users\\me\\start.bat "a b"'];
    expect(whatItRuns(words)).toMatchObject({
      command: "C:\\Users\\me\\start.bat",
      name: "start",
    });
  });
});

describe("the settings parsers", () => {
  it("reads JSON with comments and extra commas", () => {
    expect(
      parseJson('{ "a": "// no, [1,]", /* b\n */ "b": [1, 2, ], // c\n }'),
    ).toEqual({ a: "// no, [1,]", b: [1, 2] });
    expect(parseJson('{ "a": 1,\n // "b": { "x": ["y"] },\n "c": 2 }')).toEqual(
      { a: 1, c: 2 },
    );
    expect(() => parseJson('{ "a": }')).toThrow(SyntaxError);
  });

  it("reads many comments with Windows line ends at once", () => {
    const comments = "// a comment without a bracket\r\n".repeat(5000);
    expect(parseJson(`{ "a": 1,\r\n${comments}"b": 2 }`)).toEqual({
      a: 1,
      b: 2,
    });
  });

  it("reads the TOML that Codex writes", () => {
    const toml = parseToml(
      [
        'model = "gpt" # note',
        "limit = 65_536",
        "on = true",
        "since = 2026-01-02T03:04:05Z",
        "then = 2026-01-02 03:04:05",
        'long = """',
        "[mcp_servers.no]",
        '"""',
        '[mcp_servers."a.b"]',
        "command = 'C:\\bin\\x'",
        'args = ["say \\"hi\\"", # one',
        '  "\\u0041", ]',
        "env = { A = 'b', c.d = 1 }",
        "[[list]]",
        "x = 1",
        "[[list]]",
        "x = 2",
        "[list.inner]",
        "y = 3",
        "[late.inner]",
        "[late]",
      ].join("\r\n"),
    );
    expect(JSON.parse(JSON.stringify(toml))).toEqual({
      model: "gpt",
      limit: 65536,
      on: true,
      since: "2026-01-02T03:04:05Z",
      then: "2026-01-02 03:04:05",
      long: "\r\n[mcp_servers.no]\r\n",
      mcp_servers: {
        "a.b": {
          command: "C:\\bin\\x",
          args: ['say "hi"', "A"],
          env: { A: "b", c: { d: 1 } },
        },
      },
      list: [{ x: 1 }, { x: 2, inner: { y: 3 } }],
      late: { inner: {} },
    });
  });

  it("names the line of a mistake", () => {
    for (const [text, line] of [
      ['a = 1\nb = "open', "line 2"],
      ["a 1", "line 1"],
      ["a = [1 2]", "line 1"],
      ["a = 1\n\n[b", "line 3"],
      ["a = 1\na.b = 2", "line 2"],
      ["a = 1\na = 2", "line 2"],
      ["[a]\n[b]\n[a]", "line 3"],
      ['a = "\\U"', "line 1"],
      ["a = 1 b = 2", "line 1"],
      ["a =", "line 1"],
    ])
      expect(() => parseToml(text), text).toThrow(line);
  });
});
