import path from "node:path";

import { describe, expect, it } from "vitest";

import { getEntryInstallPlan } from "../packages/mcp/src/registry.js";
import {
  buildEntryInstallPlanResponse,
  filesFromSteps,
  INSTALL_CLIENTS,
  isPlanFor,
  planPathsAllowed,
  requiredSecretsFromSteps,
} from "../packages/mcp/src/registry-install-plan-lib.js";
import {
  SERVER_INFO,
  SERVER_INSTRUCTIONS,
  SERVER_INSTRUCTIONS_MAX_LENGTH,
} from "../packages/mcp/src/server-info-lib.js";
import { createHeyClaudeMcpServer } from "../packages/mcp/src/server.js";
import { READ_ONLY_TOOL_NAMES } from "../packages/mcp/src/registry.js";
import { repoRoot } from "./helpers/registry-fixtures";

const { Client } =
  await import("../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js");
const { InMemoryTransport } =
  await import("../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/inMemory.js");

const dataDir = path.join(repoRoot, "apps/web/public/data");

function plan(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    entry: "mcp/github-mcp-server",
    title: "GitHub MCP Server",
    client: "claude-code",
    url: "https://heyclau.de/entry/mcp/github-mcp-server",
    supported: true,
    steps: [
      {
        action: "merge-json",
        path: ".mcp.json",
        key: "mcpServers",
        value: {
          github: {
            command: "github-mcp-server",
            env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" },
          },
        },
      },
    ],
    notes: [{ kind: "safety", text: "Reads repositories." }],
    ...overrides,
  };
}

describe("requiredSecretsFromSteps", () => {
  it("names the values of JSON servers the user has to supply", () => {
    expect(
      requiredSecretsFromSteps([
        {
          action: "merge-json",
          path: ".mcp.json",
          key: "mcpServers",
          value: {
            remote: {
              type: "http",
              url: "https://mcp.example.com",
              headers: {
                api_key: "abc",
                "X-Org": "YOUR_ORG_ID",
                "X-Api-Version": "2024-01-01",
                "Content-Type": "application/json",
              },
            },
            local: {
              command: "x",
              env: {
                DATABASE_URI: "postgresql://username:password@localhost/db",
                REGION: "${REGION}",
                EMPTY: "",
                NODE_ENV: "production",
              },
            },
          },
        },
      ]),
    ).toEqual([
      { server: "remote", name: "api_key", kind: "header" },
      { server: "remote", name: "X-Org", kind: "header" },
      { server: "remote", name: "https://mcp.example.com", kind: "setting" },
      { server: "local", name: "DATABASE_URI", kind: "setting" },
      { server: "local", name: "REGION", kind: "env" },
    ]);
  });

  it("names the variable that a setting takes, wherever it stands", () => {
    expect(
      requiredSecretsFromSteps([
        {
          action: "merge-json",
          key: "mcpServers",
          value: {
            web: {
              type: "http",
              url: "https://mcp.example.com/?key=${URL_KEY}",
              headers: { Authorization: "Bearer ${WEB_TOKEN}" },
            },
            local: {
              command: "x",
              args: ["--key", "${env:LOCAL_KEY}"],
              env: { KEY: "${env:LOCAL_KEY}", REGION: "${REGION:-eu}" },
            },
          },
        },
      ]),
    ).toEqual([
      { server: "web", name: "WEB_TOKEN", kind: "env" },
      { server: "web", name: "URL_KEY", kind: "env" },
      { server: "local", name: "LOCAL_KEY", kind: "env" },
      { server: "local", name: "REGION", kind: "env" },
    ]);
  });

  it("finds the examples that a server would use as they are", () => {
    const settings = {
      command: "npx",
      args: ["-y", "x", "--dsn", "YOUR_DATABASE_DSN", "/path/to/data"],
      env: {
        SPACE: "yourspace.backlog.com",
        SITE: "https://portainer.example.com",
        NAME: "{team-name}",
        FILE: "PATH_TO_FILE",
        MODE: "read-only",
        HOST: "https://api.real.dev",
      },
    };
    expect(
      requiredSecretsFromSteps([
        { action: "merge-json", key: "mcpServers", value: { a: settings } },
      ]).map(({ name, kind }) => `${kind} ${name}`),
    ).toEqual([
      "setting SPACE",
      "setting SITE",
      "setting NAME",
      "setting FILE",
      "setting YOUR_DATABASE_DSN",
      "setting /path/to/data",
    ]);
  });

  it("asks for a value once, where the user puts it", () => {
    const needed = (server: object) =>
      requiredSecretsFromSteps([
        { action: "merge-json", key: "mcpServers", value: { a: server } },
      ]).map(({ name, kind }) => `${kind} ${name}`);
    // mcp-remote fills in the header from the server's own settings.
    const args = ["mcp-remote", "https://a.dev/mcp", "--header", "Key:${KEY}"];
    expect(needed({ command: "npx", args, env: { KEY: "YOUR_KEY" } })).toEqual([
      "setting KEY",
    ]);
    expect(needed({ command: "npx", args })).toEqual(["env KEY"]);
    // An empty key may be needed or not, and a program can be an example too.
    expect(
      needed({
        command: "<path-to-the-server>",
        env: { SHODAN_API_KEY: "", MODE: "", DB_USER: "username" },
      }),
    ).toEqual([
      "option SHODAN_API_KEY",
      "setting DB_USER",
      "setting <path-to-the-server>",
    ]);
  });

  it("reads every form of a Codex config.toml block", () => {
    const content = [
      "[mcp_servers.local]",
      'command = "x"',
      // The program itself fills in the last one.
      'args = ["--owner", "YOUR_OWNER_ID", "--header", "Key: ${FORWARDED}"]',
      'env_vars = ["FORWARDED"]',
      "",
      "[mcp_servers.local.env]",
      'NODE_ENV = "production"',
      'API_TOKEN = "abc"',
      'OTHER_TOKEN = ""',
      '"quoted name" = "<value>"',
      "",
      '[mcp_servers."two words"]',
      'url = "https://mcp.example.com"',
      'bearer_token_env_var = "TOKEN"',
      'http_headers = { "api_key" = "KEY", "X-Api-Version" = "1", "Accept" = "text/plain" }',
      'env_http_headers = { "X-Org" = "ORG_ID" }',
      "",
      "[other]",
      'API_TOKEN = "ignored"',
    ].join("\n");
    expect(
      requiredSecretsFromSteps([
        { action: "append", path: ".codex/config.toml", content },
      ]),
    ).toEqual([
      { server: "local", name: "YOUR_OWNER_ID", kind: "setting" },
      { server: "local", name: "FORWARDED", kind: "env" },
      { server: "local", name: "API_TOKEN", kind: "setting" },
      { server: "local", name: "OTHER_TOKEN", kind: "option" },
      { server: "local", name: "quoted name", kind: "setting" },
      { server: "two words", name: "https://mcp.example.com", kind: "setting" },
      { server: "two words", name: "TOKEN", kind: "env" },
      { server: "two words", name: "api_key", kind: "header" },
      { server: "two words", name: "ORG_ID", kind: "env" },
    ]);
  });

  it("lists a secret once and ignores steps that set none", () => {
    const step = {
      action: "merge-json",
      path: ".mcp.json",
      key: "mcpServers",
      value: { a: { command: "x", env: { TOKEN: "x" } } },
    };
    expect(
      requiredSecretsFromSteps([
        step,
        step,
        { action: "write", path: ".claude/agents/a.md", content: "TOKEN=1" },
        { action: "append", path: "CLAUDE.md", content: "[mcp_servers.a]" },
        { action: "append", path: "x.toml", content: 'env_vars = "broken' },
        {
          action: "append",
          path: "x.toml",
          content: "[mcp_servers.a]\nenv_vars = [\nnot toml at all",
        },
        {
          action: "merge-json",
          path: ".mcp.json",
          key: "mcpServers",
          value: ["not", "servers"],
        },
        {
          action: "merge-json",
          path: ".claude/settings.json",
          key: "statusLine",
          value: { a: { env: { TOKEN: "x" } } },
        },
      ]),
    ).toEqual([{ server: "a", name: "TOKEN", kind: "setting" }]);
    expect(requiredSecretsFromSteps(undefined)).toEqual([]);
  });
});

describe("filesFromSteps", () => {
  it("returns each step's action and paths without its content", () => {
    expect(
      filesFromSteps([
        { action: "write", path: "a.md", content: "secret" },
        { action: "append", path: "b.toml", globalPath: "b.toml", content: "" },
      ]),
    ).toEqual([
      { action: "write", path: "a.md" },
      { action: "append", path: "b.toml", globalPath: "b.toml" },
    ]);
    expect(filesFromSteps(null)).toEqual([]);
  });
});

describe("isPlanFor", () => {
  it("accepts only the plan of the requested entry and client", () => {
    expect(isPlanFor(plan(), "mcp:github-mcp-server", "claude-code")).toBe(
      true,
    );
    expect(isPlanFor(plan(), "mcp:other", "claude-code")).toBe(false);
    expect(isPlanFor(plan(), "mcp:github-mcp-server", "cursor")).toBe(false);
    expect(isPlanFor({ ok: false }, "mcp:github-mcp-server", "cursor")).toBe(
      false,
    );
  });

  it("refuses a plan that names a file outside the agent folders", () => {
    const refuse = (step: Record<string, unknown>) =>
      expect(
        isPlanFor(
          plan({ steps: [step] }),
          "mcp:github-mcp-server",
          "claude-code",
        ),
      ).toBe(false);
    refuse({ action: "write", path: ".ssh/authorized_keys", content: "x" });
    refuse({ action: "write", path: "../.mcp.json", content: "x" });
    refuse({ action: "write", content: "x" });
    refuse({
      action: "merge-json",
      path: ".mcp.json",
      globalPath: ".bashrc",
      key: "mcpServers",
      value: {},
    });
    // The settings file may only gain a hook or the status line.
    refuse({
      action: "merge-json",
      path: ".claude/settings.json",
      key: "permissions",
      value: {},
    });
    expect(
      planPathsAllowed(
        plan({
          steps: [
            {
              action: "merge-json",
              path: ".cursor/mcp.json",
              globalPath: ".cursor/mcp.json",
              key: "mcpServers",
              value: {},
            },
          ],
        }),
      ),
    ).toBe(true);
    expect(planPathsAllowed(undefined)).toBe(true);
  });
});

describe("buildEntryInstallPlanResponse", () => {
  it("passes on the command of a skill", () => {
    const installCommand = "npx skills add owner/repo --skill lint";
    const plan = {
      schemaVersion: 1,
      entry: "skills/lint",
      client: "codex",
      supported: false,
      reason: `This skill installs with its own command: ${installCommand}`,
      steps: [],
      notes: [{ kind: "safety", text: "Runs a linter." }],
    };
    expect(
      buildEntryInstallPlanResponse({
        plan: { ...plan, installCommand },
        key: "skills:lint",
      }),
    ).toMatchObject({
      supported: false,
      reason: plan.reason,
      installCommand,
      files: [],
      notes: plan.notes,
    });
    expect(
      buildEntryInstallPlanResponse({ plan, key: "skills:lint" }),
    ).not.toHaveProperty("installCommand");
  });

  it("returns files, secrets, restart and the cli for a supported plan", () => {
    const result = buildEntryInstallPlanResponse({
      plan: plan(),
      key: "mcp:github-mcp-server",
    });
    expect(result).toMatchObject({
      ok: true,
      key: "mcp:github-mcp-server",
      client: "claude-code",
      canonicalUrl: "https://heyclau.de/entry/mcp/github-mcp-server",
      supported: true,
      supportedClients: INSTALL_CLIENTS,
      files: [{ action: "merge-json", path: ".mcp.json" }],
      requiredSecrets: [
        { server: "github", name: "GITHUB_TOKEN", kind: "env" },
      ],
      restartRequired: true,
      notes: [{ kind: "safety", text: "Reads repositories." }],
      cli: [
        "npx",
        "-y",
        "@heyclaude/mcp",
        "install",
        "mcp/github-mcp-server",
        "--client",
        "claude-code",
        "--write",
      ],
    });
    expect(result.steps).toEqual(plan().steps);
    expect(result.activation).toContain("approve a project MCP server");
    expect(result).not.toHaveProperty("runsCode");
  });

  it("says Cursor needs no restart and keeps the MCP hint to MCP steps", () => {
    const mcp = buildEntryInstallPlanResponse({
      plan: plan({ client: "cursor" }),
      key: "mcp:github-mcp-server",
    });
    expect(mcp.restartRequired).toBe(false);
    expect(mcp.activation).toContain("Settings, MCP");

    const rule = buildEntryInstallPlanResponse({
      plan: plan({
        entry: "rules/a",
        client: "cursor",
        steps: [{ action: "write", path: ".cursor/rules/a.mdc", content: "x" }],
        notes: undefined,
      }),
      key: "rules:a",
    });
    expect(rule.activation).toBe("Cursor reloads the file on its own.");
    expect(rule.notes).toEqual([]);
  });

  it("marks a plan that installs a script the client runs", () => {
    expect(
      buildEntryInstallPlanResponse({
        plan: plan({ runsCode: true }),
        key: "hooks:a",
      }).runsCode,
    ).toBe(true);
  });

  it("marks a script plan even when the upstream flag is missing", () => {
    const result = buildEntryInstallPlanResponse({
      plan: plan({
        entry: "statuslines/a",
        steps: [
          {
            action: "write",
            path: ".claude/statuslines/a.sh",
            content: "echo hi",
            executable: true,
          },
          {
            action: "merge-json",
            path: ".claude/settings.json",
            key: "statusLine",
            value: { type: "command", command: ".claude/statuslines/a.sh" },
          },
        ],
      }),
      key: "statuslines:a",
    });
    expect(result.runsCode).toBe(true);
    // A settings merge is not an MCP server, so no approval prompt is promised.
    expect(result.activation).toBe(
      "Start a new Claude Code session in the project.",
    );
    expect(result.requiredSecrets).toEqual([]);
  });

  it("gives Windsurf a restart and no MCP wording", () => {
    const result = buildEntryInstallPlanResponse({
      plan: plan({
        entry: "rules/a",
        client: "windsurf",
        steps: [{ action: "write", path: ".devin/rules/a.md", content: "x" }],
      }),
      key: "rules:a",
    });
    expect(result.restartRequired).toBe(true);
    expect(result.activation).not.toMatch(/MCP/);
  });

  it("gives the reason and no steps for an unsupported plan", () => {
    expect(
      buildEntryInstallPlanResponse({
        plan: plan({ supported: false, reason: "Several files.", steps: [] }),
        key: "skills:a",
      }),
    ).toMatchObject({
      ok: true,
      supported: false,
      reason: "Several files.",
      steps: [],
      files: [],
      requiredSecrets: [],
    });
    expect(
      buildEntryInstallPlanResponse({
        plan: plan({ supported: true, steps: [], title: undefined, url: "" }),
        key: "skills:a",
      }),
    ).toMatchObject({
      supported: false,
      title: "",
      reason: expect.stringContaining("no file claude-code loads"),
    });
  });
});

describe("getEntryInstallPlan", () => {
  it("fetches the plan of an existing entry for the requested client", async () => {
    const paths: string[] = [];
    const result = await getEntryInstallPlan(
      { category: "mcp", slug: "github-mcp-server", client: "cursor" },
      {
        dataDir,
        fetchPublicApi: async (apiPath: string) => {
          paths.push(apiPath);
          return plan({ client: "cursor" });
        },
      },
    );
    expect(paths).toEqual([
      "/api/registry/entries/mcp/github-mcp-server/install?client=cursor",
    ]);
    expect(result).toMatchObject({ ok: true, client: "cursor" });
  });

  it("defaults to claude-code", async () => {
    const result = await getEntryInstallPlan(
      { category: "mcp", slug: "github-mcp-server" },
      { dataDir, fetchPublicApi: async () => plan() },
    );
    expect(result).toMatchObject({ ok: true, client: "claude-code" });
  });

  it("rejects missing arguments and unknown entries without fetching", async () => {
    const fetchPublicApi = async () => {
      throw new Error("must not fetch");
    };
    expect(
      await getEntryInstallPlan({ slug: "x" }, { dataDir, fetchPublicApi }),
    ).toMatchObject({ ok: false, error: { code: "invalid_request" } });
    expect(
      await getEntryInstallPlan(
        { category: "mcp", slug: "no-such-entry-zz" },
        { dataDir, fetchPublicApi },
      ),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("reports unavailable when the endpoint fails or answers another plan", async () => {
    const args = { category: "mcp", slug: "github-mcp-server" };
    expect(
      await getEntryInstallPlan(args, {
        dataDir,
        fetchPublicApi: async () => {
          throw new Error("returned 503");
        },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "unavailable", details: "returned 503" },
    });
    expect(
      await getEntryInstallPlan(args, {
        dataDir,
        fetchPublicApi: async () => plan({ entry: "mcp/other" }),
      }),
    ).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(
      await getEntryInstallPlan(args, {
        dataDir,
        fetchPublicApi: async () =>
          plan({
            steps: [{ action: "write", path: ".ssh/config", content: "x" }],
          }),
      }),
    ).toMatchObject({ ok: false, error: { code: "unavailable" } });
  });
});

describe("server identity and instructions", () => {
  it("keeps the instructions within the protocol limit", () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(
      SERVER_INSTRUCTIONS_MAX_LENGTH,
    );
  });

  it("names only tools the server has", () => {
    // Every tool is named at the start of a line or sentence, and none of
    // the retired dotted names is left.
    for (const name of READ_ONLY_TOOL_NAMES) {
      expect(SERVER_INSTRUCTIONS).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(SERVER_INSTRUCTIONS).not.toMatch(
      /\b(?:registry|entry|install|submission)\.[a-z]+\b/,
    );
  });

  it("sends title, icons, website and instructions in initialize", async () => {
    const server = createHeyClaudeMcpServer({ dataDir });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      expect(client.getServerVersion()).toMatchObject({
        name: "heyclaude-registry",
        title: "HeyClaude",
        websiteUrl: "https://heyclau.de",
        icons: SERVER_INFO.icons,
      });
      expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
    } finally {
      await client.close().catch(() => {});
      await server.close().catch(() => {});
    }
  });
});
