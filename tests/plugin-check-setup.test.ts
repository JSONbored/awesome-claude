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
import { judge } from "../integrations/plugin/skills/check-setup/scripts/keys.mjs";
import {
  parseJson,
  parseToml,
} from "../integrations/plugin/skills/check-setup/scripts/parse.mjs";
import { whatItRuns } from "../integrations/plugin/skills/check-setup/scripts/runs.mjs";

// Made-up keys, in pieces so that no scanner takes them for real ones.
const GITHUB_KEY = `ghp${"_"}${"SECRETsecret0123456789"}`;
const OPENAI_KEY = `sk${"-"}${"proj-SECRETsecret0123456789"}`;

const made: string[] = [];
afterAll(() => {
  for (const folder of made) fs.rmSync(folder, { recursive: true });
});

/** A home and a project with `files`, and the result of a check there. */
function check(files: Record<string, unknown>) {
  const base = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "check-setup-")),
  );
  made.push(base);
  const home = path.join(base, "home");
  const cwd = path.join(base, "project");
  const bin = path.join(base, "bin");
  for (const folder of [home, cwd, bin]) fs.mkdirSync(folder);
  for (const program of ["npx", "uvx", "node", "docker"])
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
  const setup = { home, cwd, env: { PATH: bin } };
  return { base, cwd, setup, result: () => checkSetup(setup) };
}

const found = (result: ReturnType<typeof checkSetup>) =>
  result.findings.map(
    ({ id, file, name, detail }) =>
      `${id} ${file} ${name}${detail ? ` (${detail})` : ""}`,
  );
const server = (settings: object) => ({ mcpServers: { it: settings } });

describe("the setup check", () => {
  it("never shows a key, wherever it is", () => {
    const { result } = check({
      "home/.claude.json": {
        mcpServers: {
          env: { command: "npx", args: ["a@1.0.0"], env: { A: GITHUB_KEY } },
          option: { command: "npx", args: ["b@1.0.0", "--token", OPENAI_KEY] },
          glued: { command: "npx", args: ["c@1.0.0", `--key=${OPENAI_KEY}`] },
          header: {
            type: "http",
            url: "https://a.example.com/mcp",
            headers: { Authorization: "Bearer SECRETsecret" },
          },
          bridge: {
            command: "npx",
            args: ["d@1.0.0", "--header", "Authorization: Bearer SECRETsecret"],
          },
          database: {
            command: "uvx",
            args: ["e==1.0", "postgresql://me:SECRETsecret@db.example.com/x"],
          },
          path: {
            type: "http",
            url: "https://b.example.com/s/SECRET0secret1/mcp",
          },
          query: {
            type: "http",
            url: "https://c.example.com/?token=SECRETsecret",
          },
        },
      },
      "home/.codex/config.toml": `[mcp_servers.toml.env]\nMY_TOKEN = "SECRETsecret"\n[mcp_servers.toml]\ncommand = "uvx"\nargs = ["f==1.0"]\n`,
      "project/.claude/settings.json": {
        hooks: {
          Stop: [
            { hooks: [{ type: "command", command: "curl -H SECRETsecret x" }] },
          ],
        },
      },
    });
    const report = result();
    expect(found(report)).toEqual([
      "key-in-file ~/.claude.json env (A)",
      "key-in-file ~/.claude.json option (argument token)",
      "key-in-file ~/.claude.json glued (argument key)",
      "key-in-file ~/.claude.json header (header Authorization)",
      "key-in-file ~/.claude.json bridge (argument Authorization)",
      "key-in-file ~/.claude.json database (argument 2)",
      "key-in-file ~/.claude.json path (the web address)",
      "key-in-file ~/.claude.json query (the web address)",
      "key-in-file ~/.codex/config.toml toml (MY_TOKEN)",
    ]);
    for (const text of [formatReport(report), JSON.stringify(report)])
      expect(text).not.toMatch(/SECRET/i);
  });

  it("tells a key that others can see from one that they cannot", () => {
    const settings = server({
      command: "npx",
      args: ["a@1.0.0"],
      env: { API_KEY: "0123456789abcdef" },
    });
    const { cwd, result } = check({ "project/.mcp.json": settings });
    const ids = () => result().findings.map(({ id }) => id);
    expect(ids()).toEqual(["key-not-ignored"]);
    fs.writeFileSync(path.join(cwd, ".gitignore"), ".mcp.json\n");
    expect(ids()).toEqual(["key-in-file"]);
    execFileSync("git", ["-C", cwd, "add", "-f", ".mcp.json"]);
    expect(ids()).toEqual(["key-in-git"]);
  });

  it("finds what keeps a server from working", () => {
    const { result } = check({
      "project/.mcp.json": {
        mcpServers: {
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
          off: { command: "no-such-program", disabled: true },
          newest: { command: "npx", args: ["-y", "@scope/tool@latest"] },
          again: { command: "npx", args: ["-y", "@scope/tool@latest"] },
        },
      },
      "project/.cursor/mcp.json":
        '{\n "mcpServers": {\n  "a": {}\n  "b": {}\n } }',
    });
    expect(found(result())).toEqual([
      "unreadable-file .cursor/mcp.json the whole file (line 4)",
      "no-type .mcp.json untyped",
      "program-missing .mcp.json gone (no-such-program)",
      "file-missing .mcp.json script (server.js)",
      "not-filled-in .mcp.json example (API_KEY)",
      "not-encrypted .mcp.json open (a.example.com)",
      "same-server-twice .mcp.json newest, again",
      "no-fixed-version .mcp.json newest (@scope/tool)",
      "no-fixed-version .mcp.json again (@scope/tool)",
    ]);
  });

  it("reads each app's own file format", () => {
    const comment =
      '{ // note\n "mcpServers": { "a": { "command": "npx" }, } }';
    const { result } = check({
      "project/.mcp.json": comment,
      "home/.cursor/mcp.json": comment,
      "home/.claude.json": {
        projects: { "$BASE/project": server({ command: "npx" }) },
      },
      "project/.vscode/mcp.json": { servers: { code: { command: "npx" } } },
      "home/.gemini/settings.json": {
        mcpServers: { g: { httpUrl: "https://a.example.com" } },
      },
    });
    const report = result();
    // Claude Code refuses a comment, Cursor does not.
    expect(found(report)).toEqual([
      "unreadable-file .mcp.json the whole file (line 1)",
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

  it("checks skills, hooks and instructions", () => {
    const skill = "---\nname: a\ndescription: Does a.\n---\n";
    const { base, result } = check({
      "home/.agents/skills/a/SKILL.md": skill,
      "home/.codex/skills/a/SKILL.md": `${skill}Other text.`,
      "home/.claude/skills/b/SKILL.md": "# No header",
      "home/.claude/skills/c/notes.txt": "",
      "project/AGENTS.md": "é".repeat(20_000),
      "project/CLAUDE.md": "x".repeat(40_000),
      "project/.claude/hooks/ok.sh": "",
      "project/.claude/settings.json": {
        hooks: {
          PreToolUse: [
            {
              hooks: [
                {
                  type: "command",
                  command: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/ok.sh --fix',
                },
                { type: "command", command: "python3 ~/hooks/gone.py" },
              ],
            },
          ],
        },
      },
    });
    fs.symlinkSync("nowhere", path.join(base, "home/.claude/skills/d"));
    // A link to the same skill is no second skill.
    fs.symlinkSync(
      path.join(base, "home/.agents/skills/a"),
      path.join(base, "home/.claude/skills/a"),
    );
    expect(found(result())).toEqual([
      "hook-file-missing .claude/settings.json PreToolUse (~/hooks/gone.py)",
      "skill-link-broken ~/.claude/skills/d d",
      "skill-empty ~/.claude/skills/c c",
      "skill-no-description ~/.claude/skills/b b",
      "skill-twice ~/.codex/skills/a a (Codex and others)",
      "long-instructions AGENTS.md Codex (40000 of 32768)",
    ]);
  });

  it("finds nothing on a computer without agents", () => {
    const { result } = check({});
    const report = result();
    expect(report.findings).toEqual([]);
    expect(formatReport(report)).toContain("Findings (0)");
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
      ["DB_PASSWORD_PROD", "correct horse"],
      ["LICENSE_KEY", "a1b2c3d4e5f6a7b8"],
      ["ANYTHING", GITHUB_KEY],
      ["DATABASE_URL", "mysql://me:abcdefgh@db.example.com/x"],
    ])
      expect(judge(name, value), name).toBe("key");
  });

  it("leaves everything else alone", () => {
    for (const [name, value] of [
      ["API_TOKEN", "${API_TOKEN}"],
      ["API_TOKEN", "Bearer ${env:API_TOKEN}"],
      ["API_TOKEN", "op://vault/item/token"],
      ["API_TOKEN", ""],
      ["API_TOKEN", 5],
      ["TOKEN_TYPE", "access_token_1"],
      ["MAX_TOKENS", "4096"],
      ["AUTH", "oauth2"],
      ["SORT_KEY", "created_at_desc"],
      ["GOOGLE_CREDENTIALS", "/home/me/key.json"],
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
      ["PROJECT", "your-project-id"],
      ["", "postgres://user:password@db.example.com/x"],
    ])
      expect(judge(name, value), value).toBe("placeholder");
    expect(judge("BUCKET", "my-bucket")).toBeNull();
  });
});

describe("whatItRuns", () => {
  const runs = (line: string) => {
    const [command, ...args] = line.split(" ");
    const { kind, name, fixed } = whatItRuns(command, args);
    return [kind, name, fixed];
  };

  it("names the package behind each way to start one", () => {
    expect(runs("npx -y @a/b")).toEqual(["npm", "@a/b", false]);
    expect(runs("npx @a/b@1.2.3 --flag")).toEqual(["npm", "@a/b", true]);
    expect(runs("npx -p a@^1.2.3 cmd")).toEqual(["npm", "a", false]);
    expect(runs("pnpm dlx a@2.0.0")).toEqual(["npm", "a", true]);
    expect(runs("npm exec -- a@2")).toEqual(["npm", "a", false]);
    expect(runs("C:\\node\\npx.cmd a")).toEqual(["npm", "a", false]);
    expect(runs("cmd /c npx a@1.0.0")).toEqual(["npm", "a", true]);
    expect(runs("env A=b uvx a==1.0")).toEqual(["pypi", "a", true]);
    expect(runs("uvx --python 3.12 a[x]@1.0.1")).toEqual(["pypi", "a", true]);
    expect(runs("uv tool run a")).toEqual(["pypi", "a", false]);
    expect(runs("uvx --from git+https://u:p@github.com/a/b@main c")).toEqual([
      "git",
      "github.com/a/b",
      false,
    ]);
    expect(runs("docker run -i --rm -e TOKEN ghcr.io/a/b:1.2")).toEqual([
      "image",
      "ghcr.io/a/b",
      true,
    ]);
    expect(runs("docker run a/b")).toEqual(["image", "a/b", false]);
    expect(runs("node /srv/index.js --x")).toEqual([
      "file",
      "index.js",
      undefined,
    ]);
    expect(runs("npx ./local")).toEqual(["file", "a local package", undefined]);
    expect(runs("github-mcp-server stdio")).toEqual([
      "program",
      "github-mcp-server",
      undefined,
    ]);
    expect(whatItRuns("sh", ["-c", "exec npx a@1.0.0"]).name).toBe("a");
    expect(whatItRuns("npx -y a@1.0.0", []).name).toBe("a");
  });
});

describe("the settings parsers", () => {
  it("reads JSON with comments and extra commas", () => {
    expect(
      parseJson('{ "a": "// no, [1,]", /* b\n */ "b": [1, 2, ], // c\n }'),
    ).toEqual({ a: "// no, [1,]", b: [1, 2] });
    expect(() => parseJson('{ "a": }')).toThrow(SyntaxError);
  });

  it("reads the TOML that Codex writes", () => {
    const toml = parseToml(
      [
        'model = "gpt" # note',
        "limit = 65_536",
        "on = true",
        "since = 2026-01-02T03:04:05Z",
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
      ].join("\r\n"),
    );
    expect(JSON.parse(JSON.stringify(toml))).toEqual({
      model: "gpt",
      limit: 65536,
      on: true,
      since: "2026-01-02T03:04:05Z",
      long: "\r\n[mcp_servers.no]\r\n",
      mcp_servers: {
        "a.b": {
          command: "C:\\bin\\x",
          args: ['say "hi"', "A"],
          env: { A: "b", c: { d: 1 } },
        },
      },
      list: [{ x: 1 }, { x: 2, inner: { y: 3 } }],
    });
  });

  it("names the line of a mistake", () => {
    for (const [text, line] of [
      ['a = 1\nb = "open', "line 2"],
      ["a 1", "line 1"],
      ["a = [1 2]", "line 1"],
      ["a = 1\n\n[b", "line 3"],
      ["a = 1\na.b = 2", "line 2"],
      ["a =", "line 1"],
    ])
      expect(() => parseToml(text), text).toThrow(line);
  });
});
