import { describe, expect, it } from "vitest";

import { checkConfig } from "@/lib/config-check-lib";
import { mayHoldKey } from "@/lib/config-copy-lib";
import { brokenLine, readConfig, type ConfigApp } from "@/lib/config-file-lib";

// Made up, and in pieces so that no scanner takes one for a real key.
const KEY = ["Zx81kQ7m", "Pl92vT4sWd"].join("");
const KEYS = [
  KEY,
  ["ghp", KEY + KEY].join("_"),
  ["sk", "proj", "Ab12Cd34_Ef56Gh78", "Ij90Kl12Mn34"].join("-"),
  "abC1/dEf2+ghI3jkL4mnO5pqR6stU7==",
];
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
const REPO = "https://github.com/me/microsoft365";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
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
      [servers({ a: { excludeTools: ["b"] } }), "Gemini CLI"],
      [servers({ a: { ...server, env: { A: "${env:A}" } } }), "Cursor"],
      // Claude Code needs a "type", and does not know this one.
      [servers({ a: { url } }), "Cursor"],
      [servers({ a: { ...server, type: "local" } }), "VS Code"],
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
      [{ command: "npx", args, env: ["A=b"] }, "env has to be a block"],
      [{ type: "http", url: "a.dev/mcp" }, "address is not complete"],
      [{ url }, 'Add "type": "http".', "Claude Code"],
      [{ url: "https://a.dev/sse" }, 'Add "type": "sse".', "Claude Code"],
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
      [{ url }, 'Claude Code would leave this server out. It also needs "ty'],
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
      [
        { command: "a", env: { A: "mongodb://me:<db_password>@a.dev/b" } },
        "A still has the placeholder",
      ],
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
      [run("uvx", "--from", `${REPO}/archive/${COMMIT}.tar.gz`, "b")],
      [run("uvx", "--from", `git+${REPO}@${COMMIT}`, "b")],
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
  const sh = (line: string) => ({ command: "sh", args: ["-c", line] });
  const run = (...args: string[]) => ({ command: "a", args });
  const inText = (key: string) => JSON.stringify({ apiKey: key });

  it("puts a name in the place of a key, and leaves what is around it", () => {
    for (const key of KEYS)
      for (const [server, expected] of [
        [sh(`API_KEY=${key} npx a`), "API_KEY=${API_KEY} npx a"],
        [sh(`API_KEY="${key}" npx a`), 'API_KEY=\\"${API_KEY}\\" npx a'],
        [sh(`npx a --api-key ${key} -v`), "npx a --api-key ${API_KEY} -v"],
        [sh(`npx a --api-key=${key} -v`), "npx a --api-key=${API_KEY} -v"],
        [
          { command: "pwsh", args: ["-c", `$env:API_KEY='${key}'; a`] },
          "$env:API_KEY='${API_KEY}'; a",
        ],
        [run("-e", `API_KEY=${key}`), '"API_KEY=${API_KEY}"'],
        [run(`--env=API_KEY=${key}`), '"--env=API_KEY=${API_KEY}"'],
        [run(`--header=X-Key: ${key}`), '"--header=X-Key: ${X_KEY}"'],
        [run("--apiKey", key), '"${API_KEY}"'],
        [run("--header", `X-Token: ${key}`), '"X-Token: ${X_TOKEN}"'],
        [run(`--config=${inText(key)}`), 'apiKey\\":\\"${API_KEY}\\"'],
        [run(JSON.stringify(inText(key))), "${API_KEY}"],
        [run(`postgres://me:${key}@a.dev/b`), "://me:${PASSWORD}@a.dev/b"],
        [run(`redis://:a#${key}@a.dev`), '"redis://:${PASSWORD}@a.dev"'],
        [run(`--url=https://a.dev/?key=${key}`), "https://a.dev/?key=${KEY}"],
        [
          { command: `npx a --header "Cookie: a=b; c=${key}"` },
          '--header \\"Cookie: ${COOKIE}\\"',
        ],
        [{ command: ["npx", "a", "--api-key", key] }, '"${API_KEY}"'],
        [{ env: { SESSION: key } }, '"${SESSION}"'],
        [{ env: { A: `\${API_KEY:-${key}}` } }, '"${API_KEY}"'],
        [{ env: { A: `X-Api-Key: ${key}` } }, '"X-Api-Key: ${X_API_KEY}"'],
        [{ env: { A: `Server=b;Password=${key};` } }, "Password=${PASSWORD};"],
        [
          { env: { A: `jdbc:db://a.dev/b?user=c&password=${key}` } },
          "?user=c&password=${PASSWORD}",
        ],
        [
          { env: { A: `amqp://b:${key}@c.dev,amqp://b:2${key}@d.dev` } },
          "amqp://b:${PASSWORD}@c.dev,amqp://b:${IT_PASSWORD}@d.dev",
        ],
        [{ env: [`API_KEY=${key}`] }, '"API_KEY=${API_KEY}"'],
        [{ env: `API_KEY=${key}` }, '"API_KEY=${API_KEY}"'],
        [{ url: `a.dev/mcp?api_key=${key}` }, "a.dev/mcp?api_key=${API_KEY}"],
        [{ type: "http", url: `${url}?code=${key}` }, "mcp?code=${CODE}"],
        [{ type: "http", url: `${url}?${key}` }, "mcp?${KEY}"],
        [
          { type: "http", url, headers: { Authorization: `Bearer ${key}` } },
          '"Bearer ${AUTHORIZATION}"',
        ],
        [{ type: "http", url, oauth: { clientSecret: key } }, "CLIENT_SECRET"],
      ] as [object, string][]) {
        const { copy, hidden } = check(server, "Claude Code");
        const written = JSON.stringify(server);
        expect(copy, written).toContain(expected);
        // Also no longer part of it.
        expect(copy, written).not.toContain(key.slice(0, 8));
        expect(hidden, written).toBeGreaterThan(0);
      }
  });

  it("leaves nothing of a value behind a name for a key", () => {
    const names = [
      ...["API_KEY", "apiKey", "DB_PASSWORD", "db.password", "MYSQL_PASS"],
      ...["access_token", "CLIENT_SECRET", "X-Api-Key", "Authorization"],
      ...["AUTH", "BASIC_AUTH", "CREDENTIALS", "OPENAI_KEY", "Cookie"],
    ];
    const values = [
      ...KEYS,
      ...[
        "Summer2024!",
        "P@ss&w0rd1",
        "it's4me!;24",
        'a1 "b2" c9xy',
        "81727374",
      ],
      ...[
        "a1cd|b2ef=c3gh,d4ij",
        "Sun=20244",
        "Zq7Wk2m=Np9Rt4Xv8",
        "admin:Sum2024!",
      ],
      ...[`me:${KEY}@10.0.0.5`, `Bearer ${KEY}`, "correct horse battery"],
      ...["/Zx8kQ7mPl9+vT4sWd3", "(par3n)Pa55", "[br4ck]Pa55", "{c0rly}Pa55"],
      ...["p%40ss%21w0rd", "0123456789abcdef0123456789abcdef"],
    ];
    const web = { type: "http", url: "https://a.dev/mcp" };
    const forms: ((name: string, value: string) => object)[] = [
      (name, value) => ({ command: "a", env: { [name]: value } }),
      (name, value) => ({ command: "a", env: [`${name}=${value}`] }),
      (name, value) => ({ ...web, headers: { [name]: value } }),
      (name, value) => ({ ...web, auth: { [name]: value } }),
      (name, value) => ({
        command: "a",
        env: { A: JSON.stringify({ [name]: value }) },
      }),
      (name, value) => run(`--${name}`, value),
      (name, value) => run(`--${name}=${value}`),
      (name, value) => run("-e", `${name}=${value}`, "a/b"),
      (name, value) => run(`--env=${name}=${value}`),
      (name, value) => run("--header", `${name}: ${value}`),
      (name, value) => run(`--header=${name}: ${value}`),
      (name, value) =>
        run("--config", JSON.stringify({ a: { [name]: value } })),
      (name, value) => sh(`${name}='${value.replaceAll("'", "")}' npx a`),
      (name, value) =>
        sh(`npx a --${name} "${value.replace(/["\\]/g, "\\$&")}" -v`),
      (name, value) => ({
        ...web,
        url: `${web.url}?${name}=${encodeURIComponent(value)}`,
      }),
    ];
    const left = forms.flatMap((form, i) =>
      names.flatMap((name) =>
        values.flatMap((value) => {
          const { copy } = check(form(name, value), "Claude Code");
          const shown = `${copy} ${decodeURIComponent(copy)}`;
          // Its parts, apart from the word in front of a key or a password.
          const parts = value
            .replace(/^Bearer |^admin:/, "")
            .match(/[a-z\d]{4,}/gi)!;
          return parts.some((part) => shown.includes(part))
            ? [`form ${i}: ${name}, ${value}`]
            : [];
        }),
      ),
    );
    expect(left).toEqual([]);
  });

  it("takes a password for one, even if it looks harmless", () => {
    for (const value of [
      ...["my_dog_rex_2019", "a cat b", "pass", "Tr0ub4$dor", 81727374],
      // Some begin as a path does.
      "/Zx8kQ7mPl9+vT4sWd3",
      "-----BEGIN PRIVATE KEY-----\nMII\n-----END PRIVATE KEY-----",
    ])
      expect(
        check({ command: "a", env: { DB_PASSWORD: value } }).copy,
        String(value),
      ).toContain('"DB_PASSWORD": "${DB_PASSWORD}"');
  });

  it("takes a password with any sign in it, and one behind a login", () => {
    for (const value of ["P@ss&word1", "it's4me!;24", 'a "b" c', "a|b=c,d"])
      expect(
        check(
          run(
            ...["-e", `DB_PASSWORD=${value}`, `--env=DB_PASSWORD=${value}`],
            ...[`--password=${value}`, "--password", value],
          ),
        ).servers[0].words.slice(1),
        value,
      ).toEqual([
        "-e",
        "DB_PASSWORD=${DB_PASSWORD}",
        "--env=DB_PASSWORD=${DB_PASSWORD}",
        "--password=${PASSWORD}",
        "--password",
        "${PASSWORD}",
      ]);
    // The names of a login count as well, with a dot in them, too.
    const phrase = "a cat 9 b";
    expect(
      check({
        command: "a",
        args: ["--db.password", phrase, `--header=X-Auth: ${phrase}`],
        env: [`OPENAI_KEY=${phrase}`, "CREDENTIALS=81727374", "AUTH=oidc"],
      }).copy,
    ).not.toMatch(/cat|8172/);
    const login = "admin:Summer2024!";
    const { copy } = check({
      command: "a",
      args: ["--auth", login, `--header=Authorization: ${login}`],
      env: { BASIC_AUTH: login },
    });
    expect(copy).not.toContain("Summer");
    const proxy = check(run("--proxy", `me:${KEY}@10.0.0.5`)).servers[0];
    expect(proxy.words[2]).toBe("me:${PASSWORD}@10.0.0.5");
  });

  it("finds a key next to a variable, a path or another command", () => {
    const left: string[] = [];
    for (const beside of [
      ...["${USER}", "${env:USER}", "$USER", "$env:USER", "disabled"],
      ...["/a/b/key.json", "~/key.json", "https://a.dev/b", "<your-key>"],
      ...["$(op read op://a/b/c)", '"$(a -b "$(whoami)" -c)"'],
    ])
      for (const name of ["API_KEY", "AUTH", "OPENAI_KEY", "CREDENTIALS", "X"])
        for (const key of [...KEYS, "Sun24", "P@ss9w0rd"])
          for (const server of [
            { env: { [name]: `user=${beside} password=${key}` } },
            { env: { [name]: `user=${beside};password=${key}` } },
            { env: { [name]: `password=${key}, user=${beside}` } },
            { headers: { [name]: `Digest user=${beside}, password=${key}` } },
            {
              env: {
                [name]: `postgres://me:\${A}${encodeURIComponent(key)}@b`,
              },
            },
            run("--header", `${name}: user=${beside} password=${key}`),
            run(`${name}=${beside} npx a --token ${key}`),
            run(`${name}=${beside} ./run --token=${key}`),
            run(`DB_PASSWORD=${key} ${name}=${beside} ./run`),
            sh(`${name}=${beside} npx a --env API_KEY="${key}"`),
            { command: `${name}=${beside} npx a --token ${key}` },
          ]) {
            const { copy } = check(server, "Claude Code");
            if (`${copy} ${decodeURIComponent(copy)}`.includes(key))
              left.push(JSON.stringify(server));
          }
    expect(left).toEqual([]);
    for (const [value, expected] of [
      ["${USER}:Sun24", "${API_KEY}"],
      [`\${A}-${KEY}`, "${API_KEY}"],
      ["${A}:${B}", "${A}:${B}"],
    ])
      expect(
        check({ command: "a", env: { API_KEY: value } }).copy,
        value,
      ).toContain(`"API_KEY": "${expected}"`);
  });

  it("takes logins apart, also those that are no web address", () => {
    for (const [value, expected] of [
      ["me:Sun24@tcp(a:3306)/b?c=d", "me:${PASSWORD}@tcp(a:3306)/b?c=d"],
      ["me:a@b/9c@10.0.0.5:80", "me:${PASSWORD}@10.0.0.5:80"],
      [
        "sqlserver://a:1433;user=b;password=Sun24;c=d",
        ";password=${PASSWORD};c",
      ],
      [
        "Endpoint=sb://a.dev/;AccessKey=Sun24",
        "a.dev/;AccessKey=${ACCESS_KEY}",
      ],
      ["https://${A}:${B}@a.dev/b", "https://${A}:${B}@a.dev/b"],
    ])
      expect(
        check({ command: "a", env: { A_URL: value } }, "Claude Code").copy,
        value,
      ).toContain(expected);
    expect(check(run("-u", "me:Sun24", "-u", "1000:1000")).servers[0]).toEqual(
      expect.objectContaining({
        words: ["a", "-u", "me:${PASSWORD}", "-u", "1000:1000"],
      }),
    );
    expect(
      check(run("--header", "Authorization:", "Bearer", "Sun24")).servers[0]
        .words[4],
    ).toBe("${AUTHORIZATION}");
  });

  it("reads the ways to write a database's login", () => {
    for (const value of [
      `user=me,password=${KEY},host=a.dev:5432`,
      `scott/${KEY}@db.a.dev:1521/ORCL`,
      `jdbc:mysql://me@a.dev:3306/db?password=${KEY}`,
      `postgresql://a.dev:5432/db?user=me@b.com&password=${KEY}`,
    ]) {
      const { copy } = check({ command: "a", env: { A: value } });
      expect(copy, value).toMatch(NAMES_A_VARIABLE);
      expect(copy, value).not.toContain(KEY);
    }
    for (const value of ["\u043f\u0430\u0440\u043e\u043b\u044c", "!?#%"])
      expect(
        check({ command: "a", env: { DB_PASSWORD: value } }).copy,
      ).not.toContain(value);
  });

  it("gives no copy if a word could still be a key", () => {
    for (const [value, expected] of [
      [{ a: `x ${KEY}` }, true],
      [{ url: `https://a.dev/${KEY}/mcp` }, true],
      [{ url: `https://${KEY}@a.dev/mcp` }, true],
      [{ a: JSON.stringify({ b: `c|${KEY}` }) }, true],
      [{ clientId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301" }, false],
      [{ url: "https://abc123def456ghi7.a.dev/mcp" }, false],
      [{ args: [`git+${REPO}@${COMMIT}`, "a==1.0.dev0+g9f8e7d6c5b4a"] }, false],
      [{ a: "${API_KEY} npx a@1.2.3", b: "/a/b1c2d3e4f5g6h7/c" }, false],
    ] as [object, boolean][])
      expect(mayHoldKey(value), JSON.stringify(value)).toBe(expected);
  });

  it("looks into what a shell asks another command", () => {
    const words = (line: string) => check(sh(line)).servers[0].words[2];
    const line = "OPENAI_KEY=$(op read op://a/b/c) npx a --key $(b c)";
    expect(words(line)).toBe(line);
    expect(
      words(`A_TOKEN=$(curl -H "X-Key: ${KEY}" b.dev | jq -r .t) npx a`),
    ).toBe('A_TOKEN=$(curl -H "X-Key: ${X_KEY}" b.dev | jq -r .t) npx a');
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
          G_TOKEN: "acme_live_...",
          MONGO_URL: "mongodb://me:<db_password>@a.dev/b",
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
      run("--from", `git+${REPO}.git@${COMMIT}`, `me/b#${COMMIT}`),
      run(`me/auth@sha256:${COMMIT}${COMMIT.slice(0, 24)}`),
      run("@me/a@0.0.0-canary-9f8e7d6c5b4a", "a==1.0.dev0+g9f8e7d6c5b4a"),
      { command: `/nix/store/${COMMIT.slice(8)}-mcp-server-2.0/bin/server` },
      sh('GITHUB_TOKEN=$(gh auth token) npx -y a@1.0.0 --key "$KEY"'),
      sh("A_KEY=$(gcloud secrets access --secret=github-token) npx a@1.0.0"),
      sh('A_KEY="$(op read "op://a/b c/d")" npx a@1.0.0'),
      sh(`echo '{"Authorization": "Bearer '"$(get-token)"'"}'`),
      sh('echo "$(date -u +%H:%M:%S)" | tee ~/a.log'),
      sh("docker run -i -u node:node -e API_KEY -v /a/b:/c a/b:1.0.0"),
      sh("AUTH_TYPE=client_credentials HOST=valkey:6379 npx a@1.0.0"),
      run("API_KEY=${API_KEY} LOG=debug ./run --port 8080"),
      { command: "a", env: { URL: `${url}?model=anthropic%2Fclaude3haiku` } },
      { command: "C:\\Program Files\\nodejs\\node.exe", cwd: "/a b/c" },
      { type: "http", url: "http://127.0.0.1:3845/mcp", timeout: 3 },
    ]) {
      const report = check(server);
      expect(report.hidden, report.copy).toBe(0);
      expect(JSON.parse(report.copy)).toEqual({ mcpServers: { it: server } });
    }
  });

  it("gives each value a name of its own", () => {
    const { copy } = checkConfig(
      servers({
        a: { command: "a", env: { API_KEY: KEY, N8N_API_KEY: `${KEY}n` } },
        "my b": { command: "b", env: { API_KEY: `2${KEY}`, PWD: `3${KEY}` } },
        c: { command: "c", env: { API_KEY: KEY, OTHER: "${C_API_KEY}" } },
      }),
    );
    expect(
      Object.values(JSON.parse(copy).mcpServers).map(
        (server) => (server as { env: object }).env,
      ),
    ).toEqual([
      { API_KEY: "${API_KEY}", N8N_API_KEY: "${N8N_API_KEY}" },
      // A shell sets PWD itself.
      { API_KEY: "${MY_B_API_KEY}", PWD: "${MY_B_PWD}" },
      { API_KEY: "${API_KEY}", OTHER: "${C_API_KEY}" },
    ]);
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
    const { copy, hidden } = checkConfig(
      JSON.stringify({
        inputs: [
          { id: "k", type: "promptString", password: true, default: KEY },
        ],
        servers: { a: { command: "node" } },
      }),
    );
    expect(copy).toContain('"password": true');
    expect(copy).not.toContain(KEY);
    expect(hidden).toBe(1);
  });

  it("has only the servers of Codex's file", () => {
    const { copy, hidden } = checkConfig(
      `[model_providers.a]
experimental_bearer_token = "${KEY}"

[mcp_servers.a]
command = "a"
args = ["--api-key", "${KEY}"]
# env = { API_KEY = "${KEY}" }
env = { B = '${KEY}', C = "d" }
startup_timeout_sec = 20
env_vars = ["LOCAL", { name = "REMOTE", source = "remote" }]

[mcp_servers."b c"]
url = "https://a.dev/mcp"
bearer_token_env_var = "ACME_CREDENTIAL"
env_http_headers = { "X Key" = "ACME_KEY" }`,
    );
    expect(hidden).toBe(2);
    expect(copy).toBe(`[mcp_servers.a]
command = "a"
args = ["--api-key", "<API_KEY>"]
startup_timeout_sec = 20
env_vars = ["LOCAL", { name = "REMOTE", source = "remote" }]

[mcp_servers.a.env]
B = "<B>"
C = "d"

[mcp_servers."b c"]
url = "https://a.dev/mcp"
bearer_token_env_var = "ACME_CREDENTIAL"

[mcp_servers."b c".env_http_headers]
"X Key" = "ACME_KEY"`);
    // The key itself in the place of a name.
    expect(
      checkConfig(
        `[mcp_servers.a]\nurl = "https://a.dev"\nbearer_token_env_var = "${KEY}"`,
      ).copy,
    ).toContain('bearer_token_env_var = "<TOKEN>"');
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
      `{"mcpServers": {"a": {"command": "${many('\\"')}`,
      ...["?", "${", "a-", "eyJ-", "a:", " ", "x=", "'", "$("].flatMap(
        (part) => [
          servers({ a: { type: "http", url: `https://a.dev/${many(part)}` } }),
          servers({ a: { command: "a", args: [many(part, 40_000)] } }),
        ],
      ),
    ])
      checkConfig(text);
    expect(performance.now() - start).toBeLessThan(15_000);
  });
});
