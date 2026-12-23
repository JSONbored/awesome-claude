import { describe, expect, it } from "vitest";

import {
  buildAgentHarnessVariants,
  buildMcpHarnessVariants,
  buildRuleHarnessVariants,
  parseMcpServers,
  setupLink,
} from "../packages/registry/src/harness-variants-lib.js";

const config = (mcpServers: unknown) => JSON.stringify({ mcpServers });

describe("parseMcpServers", () => {
  it("normalizes stdio, HTTP and SSE servers", () => {
    expect(
      parseMcpServers(
        config({
          files: {
            command: " npx ",
            args: ["-y", 7, "files-mcp"],
            env: { ROOT: "/srv", DEBUG: true },
          },
          docs: { type: "http", url: " https://example.com/mcp " },
          legacy: {
            type: "SSE",
            url: "https://example.com/sse",
            headers: { "X-Team": "core", "X-Bad": 1 },
          },
          bare: { command: "bare-mcp" },
        }),
      ),
    ).toEqual([
      {
        name: "files",
        transport: "stdio",
        command: "npx",
        args: ["-y", "files-mcp"],
        env: { ROOT: "/srv" },
      },
      {
        name: "docs",
        transport: "http",
        url: "https://example.com/mcp",
        headers: {},
      },
      {
        name: "legacy",
        transport: "sse",
        url: "https://example.com/sse",
        headers: { "X-Team": "core" },
      },
      {
        name: "bare",
        transport: "stdio",
        command: "bare-mcp",
        args: [],
        env: {},
      },
    ]);
  });

  it.each([
    ["not json"],
    ["[]"],
    ['{"servers":{}}'],
    ['{"mcpServers":[]}'],
    [config({ broken: "npx" })],
    [config({ empty: {} })],
    [config({ blank: { url: " ", command: "" } })],
    [undefined],
  ])("returns nothing for %j", (snippet) => {
    expect(parseMcpServers(snippet)).toEqual([]);
  });
});

describe("setupLink", () => {
  const link = (harness: string, server: unknown, title = "Docs MCP Server") =>
    setupLink(
      harness,
      buildMcpHarnessVariants({ configSnippet: config({ docs: server }) })?.[
        harness
      ]?.configSnippet ?? "",
      title,
    );
  const url = "https://example.com/mcp?team=a b";

  it("fills in the connector form of the Claude app", () => {
    const parsed = new URL(link("claude-desktop", { type: "http", url })!);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://claude.ai/customize/connectors",
    );
    expect([...parsed.searchParams]).toEqual([
      ["modal", "add-custom-connector"],
      ["connectorName", "Docs"],
      ["connectorUrl", url],
    ]);
  });

  it.each([
    ["Docs MCP Server for Claude", "Docs"],
    ["Docs MCP", "Docs"],
    ["Docs MCP Toolbox", "Docs MCP Toolbox"],
  ])("names the connector of %s", (title, name) => {
    const parsed = new URL(
      link("claude-desktop", { type: "http", url }, title)!,
    );
    expect(parsed.searchParams.get("connectorName")).toBe(name);
  });

  it("gives Cursor the config that the page shows for it", () => {
    const server = {
      command: "npx",
      args: ["-y", "docs-mcp"],
      env: { NAME: "Zoë", API_KEY: "${API_KEY}" },
    };
    const parsed = new URL(link("cursor", server)!);
    expect(parsed.protocol + parsed.host + parsed.pathname).toBe(
      "cursor:anysphere.cursor-deeplink/mcp/install",
    );
    expect(parsed.searchParams.get("name")).toBe("docs");
    const bytes = Uint8Array.from(
      atob(parsed.searchParams.get("config")!),
      (char) => char.charCodeAt(0),
    );
    expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual({
      ...server,
      env: { NAME: "Zoë", API_KEY: "${env:API_KEY}" },
    });
  });

  it.each([
    ["claude-desktop", { command: "npx", args: ["-y", "docs-mcp"] }],
    [
      "claude-desktop",
      { type: "http", url: "https://example.com/${TEAM}/mcp" },
    ],
    [
      "claude-desktop",
      { type: "http", url: "https://example.com/mcp?project=YOUR_PROJECT" },
    ],
    [
      "claude-desktop",
      { type: "http", url: "https://github.com@example.com/mcp" },
    ],
    ["cursor", { type: "http", url: "YOUR_SERVER_URL" }],
    ["cursor", { type: "http", url: "https://<host>/mcp" }],
    ["cursor", { type: "http", url: "https://example.com/${TEAM}/mcp" }],
    ["cursor", { type: "http", url: "https://ACCOUNT.example.com/mcp" }],
    ["cursor", { type: "http", url: "http://example.com/mcp" }],
    ["cursor", { type: "http", url: "https://token@example.com/mcp" }],
    ["cursor", { command: "/tmp/npx" }],
    ["cursor", { command: "bash", args: ["-c", "docs"] }],
    ["codex", { type: "http", url }],
    ["gemini", { type: "http", url }],
  ])("has none for %s with %j", (harness, server) => {
    expect(link(harness, server)).toBeUndefined();
  });

  it.each([
    "http://localhost:3000/mcp",
    "http://127.0.0.1:8288/mcp",
    "https://example.com:8443/mcp",
  ])("lets Cursor open %s", (address) => {
    expect(link("cursor", { type: "http", url: address })).toMatch(/^cursor:/);
  });

  it("has none for several servers at once", () => {
    const servers = { a: { command: "npx" }, b: { command: "uvx" } };
    expect(setupLink("cursor", config(servers), "Two")).toBeUndefined();
  });
});

describe("buildMcpHarnessVariants", () => {
  it("keeps Claude Code first with no overrides", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        docs: { type: "http", url: "https://e.com/mcp" },
      }),
    });
    expect(Object.keys(variants ?? {})).toEqual([
      "claude-code",
      "claude-desktop",
      "codex",
      "cursor",
      "vscode",
      "windsurf",
      "gemini",
      "zed",
    ]);
    expect(variants?.["claude-code"]).toEqual({});
  });

  it("sends Claude app users to the file for a program, and to Connectors for an address", () => {
    const claudeApp = (servers: Record<string, unknown>) =>
      buildMcpHarnessVariants({ configSnippet: config(servers) })?.[
        "claude-desktop"
      ];
    const program = claudeApp({
      docs: {
        command: "npx",
        args: ["docs"],
        env: { DOCS_KEY: "${DOCS_KEY}" },
      },
    });
    expect(JSON.parse(program?.configSnippet ?? "").mcpServers.docs).toEqual({
      command: "npx",
      args: ["docs"],
      env: { DOCS_KEY: "<DOCS_KEY>" },
    });
    expect(program?.note).toContain("claude_desktop_config.json");
    expect(program?.note).toContain("the app does not read variables");
    expect(claudeApp({ docs: { command: "npx" } })?.note).not.toContain("<");

    const url = "https://e.com/mcp";
    expect(claudeApp({ docs: { type: "http", url } })).toMatchObject({
      configSnippet: url,
      note: expect.stringContaining("Connectors"),
    });
    expect(
      claudeApp({ docs: { type: "http", url: `${url}?key=\${KEY}` } }),
    ).toMatchObject({
      configSnippet: `${url}?key=<KEY>`,
      note: expect.stringContaining("in the place of <KEY>."),
    });
    expect(
      claudeApp({
        docs: { type: "http", url: "https://ACCOUNT.e.com/YOUR_TEAM/mcp" },
      })?.note,
    ).toContain("in the place of ACCOUNT, YOUR_TEAM.");
    // Claude reaches a connector from its own servers, one address at a time.
    for (const servers of [
      { docs: { type: "http", url: "http://e.com/mcp" } },
      { docs: { type: "http", url: "https://e.com:8443/mcp" } },
      { docs: { type: "http", url: "https://localhost/mcp" } },
      { docs: { type: "http", url: "https://192.168.1.2/mcp" } },
      { docs: { type: "http", url: "https://nas.local/mcp" } },
      { docs: { type: "http", url: "YOUR_ADDRESS" } },
      { docs: { type: "http", url }, more: { type: "http", url } },
    ])
      expect(claudeApp(servers), JSON.stringify(servers)).toBeUndefined();
  });

  it("says how a connector in the Claude app sends the key", () => {
    const note = (headers: Record<string, string>) =>
      buildMcpHarnessVariants({
        configSnippet: config({
          docs: { type: "http", url: "https://e.com/mcp", headers },
        }),
      })?.["claude-desktop"]?.note?.replace(/^.*this address\. ?/, "");
    const send = "Under Sign-in method, pick API key and send it as";
    expect(note({})).toBe("");
    expect(note({ Authorization: "Bearer ${DOCS_KEY}" })).toBe(
      `${send} Authorization: Bearer.`,
    );
    expect(note({ Authorization: "Token YOUR_KEY" })).toBe(
      `${send} Authorization (no prefix), with Token in front of the key.`,
    );
    expect(note({ authorization: "${DOCS_KEY}" })).toBe(
      `${send} Authorization (no prefix).`,
    );
    expect(note({ "x-api-key": "${DOCS_KEY}", team: "YOUR_TEAM" })).toBe(
      `${send} Custom header, x-api-key. Under Other options, add the header team: YOUR_TEAM.`,
    );
    // Its form takes one key.
    expect(note({ "x-id": "${DOCS_ID}", "x-key": "${DOCS_KEY}" })).toBe(
      undefined,
    );
  });

  it("leaves a header alone that mcp-remote fills in itself", () => {
    const args = ["mcp-remote", "https://e.com/${TEAM}", "--header"];
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        docs: {
          command: "npx",
          args: [...args, "X-Key:${KEY}"],
          env: { KEY: "YOUR_KEY", TEAM: "YOUR_TEAM" },
        },
      }),
    });
    // The key stands in the file, so only the team comes from outside.
    expect(variants?.cursor?.note).toContain("takes TEAM from");
    const argsOf = (harness: "cursor" | "claude-desktop") =>
      JSON.parse(variants?.[harness]?.configSnippet ?? "").mcpServers.docs.args;
    expect(argsOf("cursor").slice(1)).toEqual([
      "https://e.com/${env:TEAM}",
      "--header",
      "X-Key:${KEY}",
    ]);
    expect(argsOf("claude-desktop").slice(1)).toEqual([
      "https://e.com/<TEAM>",
      "--header",
      "X-Key:${KEY}",
    ]);
  });

  it("returns undefined when there is no server config", () => {
    expect(
      buildMcpHarnessVariants({ configSnippet: "npx demo" }),
    ).toBeUndefined();
    expect(buildMcpHarnessVariants({})).toBeUndefined();
    expect(buildMcpHarnessVariants()).toBeUndefined();
  });

  it("translates a stdio server for each harness", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        "my files": {
          command: "npx",
          args: ["-y", "files-mcp", "--root=/srv/my dir"],
          env: { MODE: "read only", API_KEY: "${API_KEY}" },
        },
      }),
    });
    expect(variants?.codex?.installCommand).toBe(
      "codex mcp add my-files --env 'MODE=read only' --env API_KEY=\"$API_KEY\" -- npx -y files-mcp '--root=/srv/my dir'",
    );
    expect(variants?.codex?.configSnippet).toBe(
      [
        "[mcp_servers.my-files]",
        'command = "npx"',
        'args = ["-y", "files-mcp", "--root=/srv/my dir"]',
        'env_vars = ["API_KEY"]',
        "",
        "[mcp_servers.my-files.env]",
        'MODE = "read only"',
      ].join("\n"),
    );
    expect(variants?.codex?.fullCopy).toBe(variants?.codex?.configSnippet);
    expect(JSON.parse(variants?.cursor?.configSnippet ?? "")).toEqual({
      mcpServers: {
        "my files": {
          command: "npx",
          args: ["-y", "files-mcp", "--root=/srv/my dir"],
          env: { MODE: "read only", API_KEY: "${env:API_KEY}" },
        },
      },
    });
    expect(JSON.parse(variants?.gemini?.configSnippet ?? "")).toEqual({
      mcpServers: {
        "my files": {
          command: "npx",
          args: ["-y", "files-mcp", "--root=/srv/my dir"],
          env: { MODE: "read only", API_KEY: "${API_KEY}" },
        },
      },
    });
    // Neither harness installs with the Claude Code command.
    expect(variants?.cursor?.installCommand).toBe("");
    expect(variants?.gemini?.installCommand).toBe("");
    expect(variants?.cursor?.note).toContain(".cursor/mcp.json");
    expect(variants?.gemini?.note).toContain("settings.json");
    expect(variants?.codex?.note).toContain("config.toml");
  });

  it("translates a remote server and its headers", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        api: {
          type: "http",
          url: "https://api.example.com/mcp",
          headers: {
            Authorization: "Bearer ${API_TOKEN}",
            "X-Region": "us",
            "X-Team": "${TEAM}",
          },
        },
        open: { type: "http", url: "https://open.example.com/mcp" },
      }),
    });
    // The command has no option for the other headers.
    expect(variants?.codex?.installCommand).toBe("");
    expect(variants?.codex?.configSnippet).toBe(
      [
        "[mcp_servers.api]",
        'url = "https://api.example.com/mcp"',
        'bearer_token_env_var = "API_TOKEN"',
        'http_headers = { "X-Region" = "us" }',
        'env_http_headers = { "X-Team" = "TEAM" }',
        "",
        "[mcp_servers.open]",
        'url = "https://open.example.com/mcp"',
      ].join("\n"),
    );
    expect(
      JSON.parse(variants?.cursor?.configSnippet ?? "").mcpServers,
    ).toEqual({
      api: {
        url: "https://api.example.com/mcp",
        headers: {
          Authorization: "Bearer ${env:API_TOKEN}",
          "X-Region": "us",
          "X-Team": "${env:TEAM}",
        },
      },
      open: { url: "https://open.example.com/mcp" },
    });
    expect(
      JSON.parse(variants?.gemini?.configSnippet ?? "").mcpServers.open,
    ).toEqual({ httpUrl: "https://open.example.com/mcp" });
  });

  it("gives Gemini an SSE url and leaves Codex out for SSE servers", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        legacy: { type: "sse", url: "https://example.com/sse" },
      }),
    });
    expect(variants?.codex).toBeUndefined();
    expect(
      JSON.parse(variants?.gemini?.configSnippet ?? "").mcpServers.legacy,
    ).toEqual({ url: "https://example.com/sse" });
    expect(
      JSON.parse(variants?.cursor?.configSnippet ?? "").mcpServers.legacy,
    ).toEqual({ url: "https://example.com/sse" });
  });

  it("writes the form of VS Code, of Devin and of Zed", () => {
    const written = (servers: object) => {
      const variants = buildMcpHarnessVariants({
        configSnippet: config(servers),
      });
      return (["vscode", "windsurf", "zed"] as const).map((app) => {
        const { configSnippet, installCommand } = variants?.[app] ?? {};
        expect(installCommand, app).toBe(configSnippet && "");
        return configSnippet && JSON.parse(configSnippet);
      });
    };
    const tools = ["*"];
    const program = { command: "npx", args: ["a", "${DIR}"] };
    expect(
      written({ "my files": { ...program, env: { A: "${A}", B: "c" } } }),
    ).toEqual([
      {
        mcpServers: {
          "my-files": {
            type: "stdio",
            ...program,
            env: { A: "${A}", B: "c" },
            tools,
          },
        },
      },
      {
        mcpServers: {
          "my files": {
            command: "npx",
            args: ["a", "${env:DIR}"],
            env: { A: "${env:A}", B: "c" },
          },
        },
      },
      {
        context_servers: {
          "my files": {
            command: "npx",
            args: ["a", "<DIR>"],
            env: { A: "<A>", B: "c" },
          },
        },
      },
    ]);
    // VS Code reads the address before it replaces a variable in it.
    expect(
      written({
        a: { type: "http", url: "https://e.com:${PORT}/mcp" },
        b: { type: "http", url: "https://e.com/mcp?key=${KEY}" },
      })[0].mcpServers,
    ).toMatchObject({
      a: { url: "https://e.com:<PORT>/mcp" },
      b: { url: "https://e.com/mcp?key=${KEY}" },
    });
    const headers = { "X-Key": "${KEY}" };
    expect(
      written({ s: { type: "http", url: "https://${HOST}/mcp", headers } }),
    ).toEqual([
      {
        mcpServers: {
          s: { type: "http", url: "https://${HOST}/mcp", headers, tools },
        },
      },
      {
        mcpServers: {
          s: {
            url: "https://${env:HOST}/mcp",
            headers: { "X-Key": "${env:KEY}" },
          },
        },
      },
      {
        context_servers: {
          s: { url: "https://<HOST>/mcp", headers: { "X-Key": "<KEY>" } },
        },
      },
    ]);
    // Zed knows no SSE.
    const sse = { type: "sse", url: "https://e.com/sse" };
    expect(written({ s: sse })).toEqual([
      { mcpServers: { s: { ...sse, tools } } },
      { mcpServers: { s: { url: sse.url, transport: "sse" } } },
      undefined,
    ]);
  });

  it("says where the file goes, and what to set or to fill in first", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({
        s: {
          type: "http",
          url: "https://${HOST}/mcp",
          headers: { "X-Key": "${KEY}" },
        },
      }),
    });
    expect(variants?.vscode?.note).toMatch(
      /^Add to \.mcp\.json .*takes HOST and KEY from /,
    );
    expect(variants?.windsurf?.note).toMatch(
      /devin\/mcp_config\.json.*Devin Desktop now.*takes HOST and KEY from/,
    );
    expect(variants?.zed?.note).toMatch(
      /open settings file" opens them\. Put your own/,
    );
    expect(variants?.zed?.note).not.toContain("environment");
  });

  const url = "https://e.com/mcp";
  const inCodex = (server: object, name = "s") =>
    buildMcpHarnessVariants({ configSnippet: config({ [name]: server }) })
      ?.codex;

  it("has the reader fill in what Codex does not expand", () => {
    for (const [server, line] of [
      [{ command: "npx", args: ["--key=${KEY}"] }, 'args = ["--key=<KEY>"]'],
      [{ command: "${BIN}/server" }, 'command = "<BIN>/server"'],
      [
        { command: "npx", env: { URL: "https://${HOST}" } },
        'URL = "https://<HOST>"',
      ],
      [
        { type: "http", url: "https://${HOST}/mcp" },
        'url = "https://<HOST>/mcp"',
      ],
      [
        { type: "http", url, headers: { "X-Key": "key ${KEY}" } },
        'http_headers = { "X-Key" = "key <KEY>" }',
      ],
    ] as const) {
      const codex = inCodex(server);
      expect(codex?.configSnippet).toContain(line);
      expect(codex?.note).toContain("in the place of each <NAME>.");
      expect(codex?.note).not.toContain("environment");
    }
  });

  it("passes a variable on to Codex under the name that the server reads", () => {
    const codex = inCodex({ command: "npx", env: { TOKEN: "${OTHER}" } });
    expect(codex).toMatchObject({
      installCommand: 'codex mcp add s --env TOKEN="$TOKEN" -- npx',
      configSnippet: expect.stringContaining('env_vars = ["TOKEN"]'),
      note: expect.stringContaining("takes TOKEN from your environment"),
    });
    // A shell cannot have this one.
    expect(
      inCodex({ command: "npx", env: { "a-b": "${OTHER}" } })?.configSnippet,
    ).toContain('a-b = "<OTHER>"');
  });

  it("leaves a header to mcp-remote, which fills it in itself", () => {
    const args = [url, "--header", "Authorization: Bearer ${KEY}"];
    const codex = inCodex({
      command: "npx",
      args: ["mcp-remote@1.2.3", ...args],
    });
    expect(codex?.configSnippet).toContain('env_vars = ["KEY"]');
    expect(codex?.configSnippet).toContain("Bearer ${KEY}");
    expect(codex?.installCommand).toContain('--env KEY="$KEY"');
    expect(codex?.installCommand).toContain("'Authorization: Bearer ${KEY}'");
    // Another program gets the text as it is.
    expect(
      inCodex({ command: "npx", args: ["other", ...args] })?.configSnippet,
    ).toContain("Bearer <KEY>");
  });

  it("has a command for Codex only where it takes all of the server", () => {
    const codex = (headers: object) => inCodex({ type: "http", url, headers });
    const bearer = { Authorization: "Bearer ${KEY}" };
    expect(codex(bearer)?.installCommand).toBe(
      `codex mcp add s --url ${url} --bearer-token-env-var KEY`,
    );
    for (const headers of [
      { "X-Key": "${KEY}" },
      { ...bearer, "X-Team": "core" },
    ])
      expect(codex(headers)).toMatchObject({
        installCommand: "",
        note: expect.stringMatching(/^Add this to ~\/\.codex/),
      });
    expect(inCodex({ command: "npx" }, "My Files 2.0")?.installCommand).toBe(
      "codex mcp add My-Files-2.0 -- npx",
    );
  });

  it("leaves a config with more settings to Claude Code", () => {
    const server = { type: "http", url };
    for (const all of [
      { mcpServers: { s: { command: "npx", timeout: 60000 } } },
      // The file of a proxy, with the servers behind it.
      { mcpProxy: { addr: ":9090" }, mcpServers: { s: server } },
    ])
      expect(
        buildMcpHarnessVariants({ configSnippet: JSON.stringify(all) }),
      ).toEqual({ "claude-code": {} });
    // A connector of the Claude app takes an OAuth client, too.
    const oauth = { clientId: "a-client" };
    const variants = buildMcpHarnessVariants({
      configSnippet: config({ s: { ...server, oauth } }),
    });
    expect(Object.keys(variants ?? {})).toEqual([
      "claude-code",
      "claude-desktop",
    ]);
    expect(variants?.["claude-desktop"]?.note).toContain(
      "Enter a-client as the OAuth client ID",
    );
  });

  it("says when a config has examples in it", () => {
    const note = (server: object) =>
      buildMcpHarnessVariants({ configSnippet: config({ s: server }) })?.[
        "claude-code"
      ]?.note;
    for (const server of [
      { command: "npx", env: { A_URL: "https://your-company.atlassian.net" } },
      { command: "npx", args: ["--project", "YOUR_PROJECT"] },
      { command: "node", args: ["/absolute/path/to/a.js"] },
      { command: "npx", args: ["<your-org>"] },
    ])
      expect(note(server), JSON.stringify(server)).toContain("examples first");
    expect(note({ command: "npx", args: ["a"] })).toBeUndefined();
    expect(note({ command: "npx", env: { K: "${K}" } })).not.toContain(
      "examples",
    );
  });

  it("keeps to the apps that an entry supports", () => {
    const variants = buildMcpHarnessVariants({
      configSnippet: config({ s: { command: "npx" } }),
      supportedPlatforms: ["claude-code", "codex"],
    });
    expect(Object.keys(variants ?? {})).toEqual(["claude-code", "codex"]);
    const oauth = { clientId: "a-client" };
    expect(
      buildMcpHarnessVariants({
        configSnippet: config({ s: { type: "http", url, oauth } }),
        supportedPlatforms: ["claude-code"],
      }),
    ).toEqual({ "claude-code": {} });
  });

  it("derives nothing when a value uses a default expansion", () => {
    expect(
      buildMcpHarnessVariants({
        configSnippet: config({
          s: { command: "npx", args: ["${CLAUDE_PROJECT_DIR:-.}"] },
        }),
      }),
    ).toBeUndefined();
    expect(
      buildMcpHarnessVariants({
        configSnippet: config({
          s: {
            type: "http",
            url: "https://e.com/mcp",
            headers: { A: "${B:-c}" },
          },
        }),
      }),
    ).toBeUndefined();
  });
});

describe("buildAgentHarnessVariants", () => {
  const agent = (overrides: Record<string, unknown> = {}) => ({
    slug: "review-agent",
    description: "Reviews   diffs\nfor regressions.",
    body: "You review diffs.\n\n## Sources\n\n- a",
    ...overrides,
  });

  it("writes a Codex custom agent file from the prompt", () => {
    const variants = buildAgentHarnessVariants(agent());
    expect(Object.keys(variants ?? {})).toEqual(["claude-code", "codex"]);
    expect(variants?.["claude-code"]).toEqual({});
    expect(variants?.codex).toEqual({
      installCommand: "",
      configSnippet: "",
      fullCopy: [
        'name = "review_agent"',
        'description = "Reviews diffs for regressions."',
        "developer_instructions = '''",
        "You review diffs.",
        "'''",
      ].join("\n"),
      note: "Save as .codex/agents/review-agent.toml in the project, or under ~/.codex/agents/ for every project.",
    });
  });

  it("prefers the card description and falls back to the title or slug", () => {
    expect(
      buildAgentHarnessVariants(agent({ cardDescription: "Card" }))?.codex
        ?.fullCopy,
    ).toContain('description = "Card"');
    expect(
      buildAgentHarnessVariants(
        agent({ description: "", title: "Review Agent" }),
      )?.codex?.fullCopy,
    ).toContain('description = "Review Agent"');
    expect(
      buildAgentHarnessVariants(agent({ description: "" }))?.codex?.fullCopy,
    ).toContain('description = "review-agent"');
  });

  it("uses the instructions of a published subagent file", () => {
    const body = [
      "Save as `.claude/agents/review-agent.md`:",
      "",
      "```markdown",
      "---",
      "name: reviewer",
      "description: Reviews diffs",
      "---",
      "",
      "Check the diff for regressions.",
      "```",
    ].join("\n");
    expect(
      buildAgentHarnessVariants(agent({ body }))?.codex?.fullCopy,
    ).toContain(
      "developer_instructions = '''\nCheck the diff for regressions.\n'''",
    );
  });

  it("escapes a prompt that contains three single quotes", () => {
    const body = "Quote '''code''' with \"double\" quotes and a \\ backslash.";
    expect(
      buildAgentHarnessVariants(agent({ body }))?.codex?.fullCopy,
    ).toContain(
      'developer_instructions = """\nQuote \'\'\'code\'\'\' with \\"double\\" quotes and a \\\\ backslash.\n"""',
    );
  });

  it("returns undefined without a slug or a prompt", () => {
    expect(buildAgentHarnessVariants(agent({ slug: "" }))).toBeUndefined();
    expect(buildAgentHarnessVariants(agent({ body: "" }))).toBeUndefined();
    expect(
      buildAgentHarnessVariants(
        agent({
          body: "Save as `.claude/agents/x.md`:\n\n```markdown\n---\nname: x\ndescription: d\n---\n  \n```",
        }),
      ),
    ).toBeUndefined();
    expect(buildAgentHarnessVariants()).toBeUndefined();
  });
});

describe("buildRuleHarnessVariants", () => {
  const rule = (overrides: Record<string, unknown> = {}) => ({
    slug: "api-rules",
    description: "Keeps   API handlers\nconsistent.",
    body: "About this rule.",
    copySnippet: "Return JSON envelopes.",
    ...overrides,
  });

  it("writes the rule as each harness's own file", () => {
    const variants = buildRuleHarnessVariants(rule());
    expect(Object.keys(variants ?? {})).toEqual([
      "claude-code",
      "codex",
      "cursor",
      "windsurf",
    ]);
    expect(variants?.["claude-code"]).toEqual({});
    expect(variants?.codex).toEqual({
      installCommand: "",
      configSnippet: "",
      fullCopy: "Return JSON envelopes.",
      note: "Codex has no rule files. Paste this into AGENTS.md at the repository root.",
    });
    expect(variants?.cursor).toEqual({
      installCommand: "",
      configSnippet: "",
      fullCopy:
        '---\ndescription: "Keeps API handlers consistent."\nalwaysApply: true\n---\n\nReturn JSON envelopes.\n',
      note: "Save as .cursor/rules/api-rules.mdc. Cursor ignores a plain .md file in that folder.",
    });
    expect(variants?.windsurf).toEqual({
      installCommand: "",
      configSnippet: "",
      fullCopy:
        '---\ndescription: "Keeps API handlers consistent."\ntrigger: always_on\n---\n\nReturn JSON envelopes.\n',
      note: "Save as .devin/rules/api-rules.md, or .windsurf/rules/api-rules.md on older Windsurf versions.",
    });
  });

  it("uses the body without its editorial sections when there is no snippet", () => {
    const variants = buildRuleHarnessVariants(
      rule({ copySnippet: undefined, body: "Use hooks.\n\n## Sources\n\n- a" }),
    );
    expect(variants?.codex?.fullCopy).toBe("Use hooks.");
  });

  it("quotes the description and falls back to the card text, title or slug", () => {
    expect(
      buildRuleHarnessVariants(rule({ cardDescription: 'Say "no": always' }))
        ?.cursor?.fullCopy,
    ).toContain('description: "Say \\"no\\": always"');
    expect(
      buildRuleHarnessVariants(rule({ description: "", title: "API Rules" }))
        ?.cursor?.fullCopy,
    ).toContain('description: "API Rules"');
    expect(
      buildRuleHarnessVariants(rule({ description: "" }))?.windsurf?.fullCopy,
    ).toContain('description: "api-rules"');
  });

  it("returns nothing without a slug, a rule, or for a rule with its own frontmatter", () => {
    expect(buildRuleHarnessVariants()).toBeUndefined();
    expect(buildRuleHarnessVariants(rule({ slug: " " }))).toBeUndefined();
    expect(
      buildRuleHarnessVariants(rule({ copySnippet: "", body: " " })),
    ).toBeUndefined();
    expect(
      buildRuleHarnessVariants(
        rule({ copySnippet: "---\npaths:\n  - src/**\n---\n\nUse hooks." }),
      ),
    ).toBeUndefined();
  });
});
