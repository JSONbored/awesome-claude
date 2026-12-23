import { describe, expect, it } from "vitest";

import { checkConfig } from "@/lib/config-check-lib";
import { brokenLine, readConfig, type ConfigApp } from "@/lib/config-file-lib";

// Made up, and in pieces so that no scanner takes it for a real key.
const KEY = ["Zx81kQ7m", "Pl92vT4sWd"].join("");
const NAMES_A_VARIABLE = /\$\{(?:env:)?[A-Z_]+\}|<[A-Z_]+>/;

const servers = (all: object) => JSON.stringify({ mcpServers: all });
const check = (server: unknown, app?: ConfigApp) =>
  checkConfig(servers({ it: server }), app);
/** What the check says about one server of an app. */
const about = (server: unknown, app?: ConfigApp) => {
  const [{ mistakes, hints }] = check(server, app).servers;
  return { mistakes, hints };
};
const fine = { mistakes: [], hints: [] };
const url = "https://a.dev/mcp";

describe("reading a config", () => {
  it("knows the app by the form of its file", () => {
    const server = { command: "node", args: ["a.js"] };
    for (const [text, app] of [
      [servers({ a: server }), "Claude Code"],
      [JSON.stringify({ servers: { a: server } }), "VS Code"],
      [JSON.stringify({ context_servers: { a: server } }), "Zed"],
      [servers({ a: { httpUrl: url } }), "Gemini CLI"],
      [servers({ a: { serverUrl: url } }), "Devin"],
      [servers({ a: { ...server, env: { A: "${env:A}" } } }), "Cursor"],
      ['# mine\n[mcp_servers.a]\ncommand = "node"', "Codex"],
    ]) {
      const report = checkConfig(text);
      expect([report.app, report.servers.length], text).toEqual([app, 1]);
    }
    // The visitor knows better.
    expect(check(server, "Cursor").app).toBe("Cursor");
  });

  it("takes the part that a guide shows, and says what is around it", () => {
    const server = { command: "node", args: ["a.js"] };
    for (const [text, mistake] of [
      [servers({ a: server }).slice(1, -1), "between { and }"],
      [JSON.stringify({ a: server }), 'the servers stand in a block "mcp'],
      [JSON.stringify(server), "a server has a name"],
      [
        JSON.stringify({ servers: { a: { url } } }).replace(/^/, " "),
        'looks for its servers in "mcpServers"',
      ],
    ]) {
      const report = checkConfig(text, "Claude Code");
      expect(report.servers, text).toHaveLength(1);
      expect(report.mistakes[0], text).toContain(mistake);
    }
  });

  it("reads the servers of each project in Claude Code's own file", () => {
    const report = checkConfig(
      JSON.stringify({
        oauthAccount: { emailAddress: "me@example.com" },
        mcpServers: { a: { command: "node" } },
        projects: { "/me/site": { mcpServers: { b: { url } } } },
      }),
    );
    expect(report.servers.map(({ name, folder }) => [name, folder])).toEqual([
      ["a", undefined],
      ["b", "/me/site"],
    ]);
    expect(report.servers[1].mistakes[0]).toContain('no "type"');
    expect(report.copy).toContain("/me/site");
    // Only the servers are in the copy.
    expect(report.copy).not.toContain("me@example.com");
  });

  it("names the line of a mistake, and nothing of the text", () => {
    const text = `{\n  "mcpServers": {\n    "a": { "env": { "API_KEY": ${KEY} } }\n  }\n}`;
    const { problem } = checkConfig(text);
    expect(problem).toContain("line 3");
    expect(problem).not.toContain(KEY.slice(0, 4));
    expect(checkConfig("[mcp_servers.a]\ncommand = npx x").problem).toContain(
      "line 2",
    );
    for (const [broken, line] of [
      ['{\n"a": 1,\n}', 3],
      ['{\n"a" 1}', 2],
      ["[1,\n2\n3]", 3],
      ['{"a": [1, 2, {"b": []}],\n"c": {}} x', 2],
      ["{'a': 1}", 1],
      ['{\n\n\n"a": [}\n', 4],
    ] as const)
      expect(brokenLine(broken), broken).toBe(line);
  });

  it("tells who refuses comments", () => {
    const text = `{\n  // mine\n  "mcpServers": { "a": { "command": "node" } },\n}`;
    expect(checkConfig(text, "Claude Code").mistakes[0]).toContain("line 2");
    expect(checkConfig(text, "Cursor").mistakes).toEqual([]);
  });

  it("says why it reads nothing", () => {
    for (const [text, problem] of [
      ["  ", "Paste a config first."],
      ["npx -y a", "This is no config."],
      ['{"a": 1}', "There are no servers here."],
      ["x".repeat(100_001), "This is too long."],
    ])
      expect(checkConfig(text).problem, problem).toContain(problem);
    expect(readConfig("{}")).toContain("no servers");
  });
});

describe("what an app makes of a server", () => {
  it("finds what keeps it from starting", () => {
    const args = ["a@1.0.0"];
    for (const [server, mistake, app] of [
      ["npx", "a block in { }"],
      [{}, "neither a command nor an address"],
      [{ command: ["npx", ...args] }, "one text in quotes"],
      [{ command: "npx -y a@1.0.0" }, 'Only "npx" goes into the command'],
      [{ command: "A=b npx", args }, "A is a variable"],
      [{ command: "~/bin/a" }, "does not replace the ~"],
      [{ command: "npx", args: "a" }, "args has to be a list"],
      [{ command: "npx", args: [...args, 1] }, 'a number in "args"'],
      [{ command: "npx", args, env: { PORT: 1 } }, "the value of PORT"],
      [{ type: "http", url: "a.dev/mcp" }, "address is not complete"],
      [{ url }, 'Add "type": "http".'],
      [{ url: "https://a.dev/sse" }, 'Add "type": "sse".'],
      [{ type: "http", url }, "under Connectors", "Claude app"],
      [{ url, bearer_token: "x" }, "does not start with this file", "Codex"],
    ] as [unknown, string, ConfigApp?][]) {
      const { mistakes } = about(server, app);
      expect(mistakes, mistake).toEqual([expect.stringContaining(mistake)]);
    }
  });

  it("gives a hint where something is not as it seems", () => {
    const type = "http";
    const run = (command: string, ...args: string[]) => ({ command, args });
    for (const [server, hint, app] of [
      [run("npx", "-y", "@a/b"), "Name one, as in @a/b@x.y.z."],
      [run("uvx", "a"), "Name one, as in a@x.y.z."],
      [run("uvx", "--from", "a[x]", "b"), "Name one, as in a==x.y.z."],
      [run("docker", "run", "-i", "mcp/fetch"), "or the digest"],
      [
        run("uvx", "--from", "git+https://github.com/a/b", "c"),
        "Name a commit",
      ],
      [run("npx", "https://a.dev/install"), "takes what is at a.dev/install"],
      [run("bash", "-c", "cd /a && npm start"), "runs a line in a shell"],
      [{ type, url: "http://a.dev/mcp" }, "has no https"],
      [{ command: "a", disabled: true }, '"disabled" does nothing'],
      [{ command: "a", env: { B: " c" } }, "B begins or ends with a space"],
      [{ command: "a", env: { B: "${env:C}" } }, "${NAME}", "Claude Code"],
      [{ url, headers: { B: "${C}" } }, "${env:NAME}", "Cursor"],
      [{ command: "a", env: { B: "${C}" } }, "replaces none", "Claude app"],
      [{ command: "a", env: { API_KEY: KEY } }, "API_KEY holds a key"],
      [run("a", "--api-key", KEY), "The argument api-key holds a key"],
      [
        { type, url, headers: { "X-Key": KEY } },
        "The header X-Key holds a key",
      ],
      [{ type, url: `${url}?token=${KEY}` }, "The web address holds a key"],
      [{ type, url: `https://a.dev/s/${KEY}` }, "has a random part"],
      [{ command: "a", env: { API_KEY: "<your-key>" } }, "still has the plac"],
      [run("node", "/path/to/server.js"), "Argument 1 still has the plac"],
    ] as [unknown, string, ConfigApp?][]) {
      const { hints, mistakes } = about(server, app);
      expect(mistakes, hint).toEqual([]);
      expect(hints, hint).toEqual([expect.stringContaining(hint)]);
    }
  });

  it("has nothing to say about what is in order", () => {
    const run = (command: string, ...args: string[]) => ({ command, args });
    for (const [server, app] of [
      [run("npx", "-y", "todo-mcp@1.0.0")],
      [run("uvx", "-p", "3.12", "a@1.2.3")],
      [run("uvx", "--from", ".", "a")],
      [run("cmd", "/c", "npx", "-y", "a@1.0.0")],
      [run("docker", "mcp", "gateway", "run")],
      [run("docker", "run", "--env", "AWS_REGION=us-east-1", "a/b:1.2")],
      [{ type: "http", url }],
      [{ url }, "Cursor"],
      [{ command: "npx -y a@1.0.0" }, "Cursor"],
      [{ url: "unix:///tmp/a.sock" }, "VS Code"],
      [{ httpUrl: url }, "Gemini CLI"],
      [{ excludeTools: ["a"] }, "Gemini CLI"],
      [{ settings: { a: 1 } }, "Zed"],
      [{ type: "http", url: "${BASE_URL:-https://a.dev}/mcp" }, "Claude Code"],
    ] as [unknown, ConfigApp?][])
      expect(about(server, app), JSON.stringify(server)).toEqual(fine);
  });

  it("says where a server runs", () => {
    const runs = (server: object) => check(server).servers[0].runs;
    expect(runs({ command: "node" })).toBe("here");
    expect(runs({ type: "http", url: "http://127.0.0.1:3845/mcp" })).toBe(
      "near",
    );
    expect(runs({ type: "http", url })).toBe("elsewhere");
    expect(runs({})).toBe("nowhere");
  });
});

describe("the copy without keys", () => {
  const inText = JSON.stringify({ apiKey: KEY });

  it("holds none, wherever it was", () => {
    for (const server of [
      { command: "sh", args: ["-c", `export API_KEY=${KEY} && npx a`] },
      { command: "sh", args: ["-c", `npx a --api-key ${KEY}`] },
      { command: "docker", args: ["run", `-e API_KEY=${KEY}`, "a/b:1.2"] },
      { command: "docker", args: ["run", `--env=API_KEY=${KEY}`, "a/b:1.2"] },
      { command: `npx a@1.0.0 --header "X-Api-Key: ${KEY}"` },
      { command: ["npx", "a", "--api-key", KEY] },
      { command: "a", args: ["--header", `Authorization: Basic ${KEY}`] },
      { command: "a", args: [`--header=Cookie: sid=${KEY}`] },
      { command: "a", args: ["--accessToken", KEY, `--key=${KEY}`] },
      { command: "a", args: [`--config=${inText}`, `[${inText}]`] },
      { command: "a", args: [JSON.stringify(inText)] },
      { command: "a", args: [`--url=https://a.dev/?key=${KEY}`] },
      { command: "a", args: [`postgres://me:a@${KEY}@db.dev/a?ssl=1`] },
      { command: "a", args: ["--from", `git+https://${KEY}@github.com/a/b`] },
      { env: { DATABASE_URL: `mysql://me:a#${KEY}@db.dev/a` } },
      { env: { DB_PASS: KEY, GH_PAT: KEY, HEADERS: inText } },
      { env: { PRIVATE_KEY_PEM: KEY, A: `Server=b;Password=${KEY};` } },
      { env: { DB_PASSWORD: 81727374 } },
      { env: { A: `\${API_KEY:-${KEY}}` } },
      { url: `https://<host>/mcp?key=${KEY}#access_token=${KEY}` },
      { url: `https://a.dev/s/${KEY}/mcp` },
      { url, headers: { Authorization: `Bearer ${KEY}`, Cookie: KEY } },
      { url, auth: { CLIENT_SECRET: KEY }, oauth: { clientSecret: KEY } },
    ]) {
      const report = check(server);
      const shown = JSON.stringify(report);
      expect(shown, JSON.stringify(server)).not.toMatch(
        new RegExp(`${KEY}|81727374`),
      );
      expect(report.copy, shown).toMatch(NAMES_A_VARIABLE);
      expect(report.hidden).toBeGreaterThan(0);
    }
  });

  it("leaves everything else as it is", () => {
    for (const server of [
      {
        env: {
          A_TOKEN: "$GITHUB_PAT",
          B_KEY: "%NAME%",
          C_KEY: "${file:/run/a}",
          D_KEY: "${API_KEY:-}",
          E_KEY: "op://vault/a/b",
          F_KEY: "YOUR_API_KEY",
          GOOGLE_APPLICATION_CREDENTIALS: "~/gcp.json",
          MAX_TOKENS: "4096",
          NODE_ENV: "production",
          AUTH: "disabled",
          TOKEN_URL: "https://a.dev/token",
          PORT: "3000",
        },
      },
      {
        command: "npx",
        args: [
          ...["mcp-remote@0.1.0", url, "--ssl-key", "server.key"],
          ...["--authorize-param", "prompt=consent"],
          ...["--header", "Authorization:${AUTH_HEADER}"],
          ...["--static-oauth-client-metadata", '{ "scope": "read" }'],
        ],
      },
      {
        command: "docker",
        args: ["run", "--env", "AWS_REGION=eu", "-v", "auth:/a", "me/auth:1.2"],
      },
      { command: "C:\\Program Files\\nodejs\\node.exe", cwd: "/a b/c" },
      { type: "http", url: "http://127.0.0.1:3845/mcp", timeout: 3 },
    ]) {
      const report = check(server);
      expect(report.hidden, report.copy).toBe(0);
      expect(JSON.parse(report.copy)).toEqual({ mcpServers: { it: server } });
    }
  });

  it("keeps a command around its key", () => {
    const [server] = check({
      command: "sh",
      args: ["-c", `API_KEY=${KEY} npx a@1.0.0`],
    }).servers;
    expect(server.words[2]).toBe("API_KEY=${API_KEY} npx a@1.0.0");
  });

  it("names a variable as the app reads it", () => {
    const server = { command: "a", env: { B_TOKEN: KEY } };
    const copy = (text: string, app?: ConfigApp) =>
      NAMES_A_VARIABLE.exec(checkConfig(text, app).copy)?.[0];
    expect(copy(servers({ a: server }))).toBe("${B_TOKEN}");
    expect(copy(servers({ a: server }), "Cursor")).toBe("${env:B_TOKEN}");
    expect(copy(servers({ a: server }), "VS Code")).toBe("${B_TOKEN}");
    expect(copy(JSON.stringify({ servers: { a: server } }))).toBe(
      "${env:B_TOKEN}",
    );
    expect(copy(servers({ a: server }), "Claude app")).toBe("<B_TOKEN>");
  });

  it("takes the answer out of a question of VS Code", () => {
    const { copy } = checkConfig(
      JSON.stringify({
        inputs: [
          { id: "k", type: "promptString", password: true, default: KEY },
        ],
        servers: { a: { command: "node" } },
      }),
    );
    expect(copy).toContain('"password": true');
    expect(copy).not.toContain(KEY);
  });

  it("leaves the comments in the file of Codex", () => {
    const { copy, hidden } = checkConfig(
      `# mine\n[mcp_servers.a]\ncommand = "a"\nargs = ["--api-key", "${KEY}"]\nenv = { B = '${KEY}' }\n`,
    );
    expect(hidden).toBe(1);
    expect(copy).toBe(
      `# mine\n[mcp_servers.a]\ncommand = "a"\nargs = ["--api-key", "<API_KEY>"]\nenv = { B = "<API_KEY>" }`,
    );
  });
});

describe("hard input", () => {
  it("is read at once, or refused", () => {
    const many = (text: string, count = 90_000) =>
      text.repeat(Math.floor(count / text.length));
    const start = performance.now();
    for (const text of [
      many("\n"),
      many("["),
      many('"'),
      `{"mcpServers": {"a": {"args": ${many("[", 40_000)}${many("]", 40_000)}}}}`,
      ...["?", "${", "a-", "eyJ-", "a:", " ", "x="].flatMap((part) => [
        servers({ a: { type: "http", url: `https://a.dev/${many(part)}` } }),
        servers({ a: { command: "a", args: [many(part, 40_000)] } }),
      ]),
    ])
      checkConfig(text);
    expect(performance.now() - start).toBeLessThan(15_000);
  });
});
