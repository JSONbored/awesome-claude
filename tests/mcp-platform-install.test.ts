import { describe, expect, it } from "vitest";
import { forInstallPlatform } from "../packages/mcp/src/registry-platform-install-lib.js";
import {
  getInstallGuidance,
  planWorkflowToolbox,
  recommendForTask,
} from "../packages/mcp/src/registry-tool-orchestration-lib.js";

const endpoint = "https://example.com/mcp";
const config = { type: "http", url: endpoint };
const demo = {
  category: "mcp",
  slug: "demo",
  title: "Demo",
  description: "Example",
  platforms: ["claude-code", "codex"],
  installable: true,
  installCommand: "claude mcp add --transport http demo " + endpoint,
  configSnippet: JSON.stringify({ mcpServers: { demo: config } }),
  documentationUrl: "https://example.com/docs",
  safetyNotes: ["Review permissions."],
};
function options(entry: object) {
  return {
    readJsonArtifact: async (path: string) =>
      path.startsWith("entries/") ? { entry } : { entries: [entry] },
  };
}
const toml = '[mcp_servers.demo]\nurl = "https://example.com/mcp"';
const codexCommand = "codex mcp add demo --url " + endpoint;
describe("client-specific setup", () => {
  it("returns Codex config and Codex's own command through all three tools", async () => {
    const opts = options(demo);
    const result = await getInstallGuidance(
      { ...demo, platform: "openai" },
      opts,
    );
    expect(result).toMatchObject({
      platform: "codex",
      installCommand: codexCommand,
      configSnippet: toml,
      documentationUrl: demo.documentationUrl,
      safetyNotes: demo.safetyNotes,
    });
    const plan = await planWorkflowToolbox(
      { goal: "demo", platform: "codex" },
      opts,
    );
    const rec = await recommendForTask(
      { task: "demo", platform: "codex" },
      opts,
    );
    for (const row of [plan.entries[0], rec.recommendations[0]]) {
      expect(row.install.configSnippet).toBe(toml);
      expect(row.install.installCommand).toBe(codexCommand);
    }
    expect(JSON.stringify([plan, rec])).not.toContain("claude mcp add");
  });
  it("translates a managed package runner with its environment", () => {
    const input = {
      ...demo,
      configSnippet: JSON.stringify({
        mcpServers: {
          demo: {
            command: "npx",
            args: ["-y", "demo-mcp"],
            env: { API_KEY: "${API_KEY}", MODE: "fast" },
          },
        },
      }),
    };
    expect(forInstallPlatform(input, "codex")).toMatchObject({
      installCommand:
        'codex mcp add demo --env API_KEY="$API_KEY" --env MODE=fast -- npx -y demo-mcp',
      configSnippet: [
        "[mcp_servers.demo]",
        'command = "npx"',
        'args = ["-y", "demo-mcp"]',
        'env_vars = ["API_KEY"]',
        "",
        "[mcp_servers.demo.env]",
        'MODE = "fast"',
      ].join("\n"),
    });
    const cursor = forInstallPlatform(input, "cursor");
    expect(cursor.installCommand).toBe("");
    expect(JSON.parse(cursor.configSnippet).mcpServers.demo.env).toEqual({
      API_KEY: "${env:API_KEY}",
      MODE: "fast",
    });
    expect(
      JSON.parse(forInstallPlatform(input, "gemini").configSnippet).mcpServers
        .demo.env.API_KEY,
    ).toBe("${API_KEY}");
    expect(forInstallPlatform(input, "claude-code")).toMatchObject({
      configSnippet: input.configSnippet,
      setupNote: expect.stringContaining(
        "under env in ~/.claude/settings.json",
      ),
    });
  });
  it("tells an agent how the config gets into the client", async () => {
    const guide = (platform: string) =>
      getInstallGuidance({ ...demo, platform }, options(demo));
    expect(await guide("claude-desktop")).toMatchObject({
      configSnippet: endpoint,
      setupNote: expect.stringContaining("open Connectors"),
      setupLink: expect.stringContaining(
        `connectorUrl=${encodeURIComponent(endpoint)}`,
      ),
    });
    expect((await guide("cursor")).setupLink).toMatch(/^cursor:/);
    // The address of the demo is an example.
    const claudeCode = await guide("claude-code");
    expect(claudeCode).not.toHaveProperty("setupLink");
    expect(claudeCode.setupNote).toBe(
      "Put your own values in the place of the examples first.",
    );
    const plan = await planWorkflowToolbox(
      { goal: "demo", platform: "claude-desktop" },
      options({ ...demo, platforms: ["claude-desktop"] }),
    );
    for (const step of [plan.entries[0].install, plan.installPlan[0]])
      expect(step).toMatchObject({
        configSnippet: endpoint,
        setupNote: expect.stringContaining("open Connectors"),
        setupLink: expect.stringContaining("claude.ai/customize/connectors"),
      });
  });
  it("writes each client's own keys for a remote server", () => {
    const headers = { Authorization: "Bearer ${TOKEN}" };
    const input = {
      ...demo,
      configSnippet: JSON.stringify({
        mcpServers: { demo: { ...config, headers } },
      }),
    };
    expect(
      JSON.parse(forInstallPlatform(input, "gemini").configSnippet),
    ).toEqual({ mcpServers: { demo: { httpUrl: endpoint, headers } } });
    expect(
      JSON.parse(forInstallPlatform(input, "cursor").configSnippet),
    ).toEqual({
      mcpServers: {
        demo: {
          url: endpoint,
          headers: { Authorization: "Bearer ${env:TOKEN}" },
        },
      },
    });
  });
  it("gives no app a variable in a form that it does not replace", () => {
    const docker = { command: "docker", args: ["run", "-i", "a/b"] };
    const setup = (server: object, platform: string) =>
      forInstallPlatform(
        {
          ...demo,
          configSnippet: JSON.stringify({ mcpServers: { demo: server } }),
        },
        platform,
      );
    // Also for a server that no one-click button installs.
    const program = { ...docker, env: { DEMO_KEY: "${DEMO_KEY}" } };
    for (const [platform, value] of [
      ["claude-code", "${DEMO_KEY}"],
      ["cursor", "${env:DEMO_KEY}"],
      ["claude-desktop", "<DEMO_KEY>"],
    ]) {
      const { configSnippet, setupNote } = setup(program, platform);
      expect(JSON.parse(configSnippet).mcpServers.demo.env).toEqual({
        DEMO_KEY: value,
      });
      expect(setupNote, platform).toMatch(/DEMO_KEY|<NAME>/);
    }
    // With a setting that no translation carries, there is none to give.
    const special = { ...program, autoApprove: ["read"] };
    expect(setup(special, "claude-code").configSnippet).toContain(
      "autoApprove",
    );
    for (const platform of ["cursor", "claude-desktop"])
      expect(setup(special, platform).configSnippet, platform).toBe("");
    // Nor for a text. The file in it can be that of another program.
    const text =
      'For a proxy:\n{ "mcpServers": { "demo": { "url": "https://a" } } }';
    for (const [platform, expected] of [
      ["claude-code", text],
      ["cursor", ""],
      ["claude-desktop", ""],
    ])
      expect(
        forInstallPlatform({ ...demo, configSnippet: text }, platform)
          .configSnippet,
        platform,
      ).toBe(expected);
    // The Claude app's file does not load a web address.
    const web = { type: "http", url: "http://localhost:3000/mcp" };
    expect(setup(web, "claude-desktop").configSnippet).toBe("");
    expect(setup(web, "cursor").configSnippet).toContain("localhost");
  });
  it("leaves a server with settings it cannot carry untranslated", () => {
    const configSnippet = JSON.stringify({
      mcpServers: { demo: { ...config, oauth: { clientId: "demo" } } },
    });
    const input = { ...demo, configSnippet };
    for (const platform of ["gemini", "codex", "cursor"])
      expect(forInstallPlatform(input, platform).configSnippet).toBe("");
    // A connector of the Claude app takes the client on its own.
    expect(forInstallPlatform(input, "claude-desktop")).toMatchObject({
      configSnippet: endpoint,
      setupNote: expect.stringContaining("Enter demo as the OAuth client ID"),
    });
    for (const snippet of [
      "not json",
      JSON.stringify({ mcpServers: { demo: 1 } }),
    ]) {
      const odd = { ...demo, configSnippet: snippet };
      expect(forInstallPlatform(odd, "cursor").configSnippet).toBe("");
      expect(forInstallPlatform(odd, "claude").configSnippet).toBe(snippet);
    }
    expect(
      forInstallPlatform({ ...demo, configSnippet: undefined }, "gemini")
        .configSnippet,
    ).toBe("");
  });
  it("keeps a skill discoverable without offering another client's plugin", async () => {
    const opts = options({
      ...demo,
      category: "skills",
      installCommand: "",
      commandSyntax: "/plugin marketplace add org/repo",
      configSnippet: "",
    });
    const plan = await planWorkflowToolbox(
      { goal: "demo", platform: "codex" },
      opts,
    );
    expect(plan.entries[0].install).toMatchObject({
      installable: false,
      note: expect.stringContaining("client-specific"),
    });
    expect(plan.installPlan).toEqual([]);
    const claude = await planWorkflowToolbox(
      { goal: "demo", platform: "claude" },
      opts,
    );
    expect(claude.installPlan[0].installCommand).toBe(
      "/plugin marketplace add org/repo",
    );
  });
  it("offers the skills CLI to the clients it installs into", async () => {
    const skill = { ...demo, category: "skills", configSnippet: "" };
    const offered = (installCommand: string, platform: string) =>
      forInstallPlatform({ ...skill, installCommand }, platform)
        .installCommand === installCommand;
    const command = "npx skills add https://heyclau.de/entry/skills/demo";
    const agents = ["claude", "codex", "cursor", "gemini", "windsurf", "zed"];
    for (const platform of agents) {
      expect(offered(command, platform)).toBe(true);
      expect(offered("npx -y skills@1.12.1 add owner/repo", platform)).toBe(
        true,
      );
    }
    // Not coding agents, or not ones the CLI installs into.
    for (const platform of [
      "claude-desktop",
      "claude.ai",
      "raycast",
      "aider",
      "api",
    ]) {
      expect(offered(command, platform)).toBe(false);
    }
    const plan = await planWorkflowToolbox(
      { goal: "demo", platform: "codex" },
      options({ ...skill, installCommand: command }),
    );
    expect(plan.installPlan[0].installCommand).toBe(command);
  });
  it("offers a skill's other installer to the agent it names, or to all", () => {
    const offeredTo = (installCommand: string, category = "skills") =>
      ["claude", "codex", "cursor", "claude-desktop"].filter(
        (platform) =>
          forInstallPlatform(
            { ...demo, category, configSnippet: "", installCommand },
            platform,
          ).installCommand,
      );
    expect(offeredTo("apm install owner/repo")).toEqual([
      "claude",
      "codex",
      "cursor",
    ]);
    expect(offeredTo("npx @owner/demo install claude-code")).toEqual([
      "claude",
    ]);
    expect(offeredTo("npx @owner/demo install cursor")).toEqual(["cursor"]);
    expect(
      offeredTo("git clone https://github.com/o/demo ~/.claude/skills/demo"),
    ).toEqual(["claude"]);
    // Only a skill's command is known to install the entry into an agent.
    expect(offeredTo("npx @owner/demo install cursor", "mcp")).toEqual([]);
  });
  it("keeps a skills CLI command to the agents it names", () => {
    const offeredTo = (options: string) =>
      ["claude", "codex", "cursor", "gemini", "continue"].filter(
        (platform) =>
          forInstallPlatform(
            {
              ...demo,
              category: "skills",
              configSnippet: "",
              installCommand: `npx skills add owner/repo --skill demo ${options}`,
            },
            platform,
          ).installCommand,
      );
    // Codex, Cursor and Gemini read one shared folder; Claude Code does not.
    const shared = ["codex", "cursor", "gemini"];
    expect(offeredTo("--agent universal --yes")).toEqual(shared);
    expect(offeredTo("-a codex")).toEqual(shared);
    expect(offeredTo("--agent codex claude-code cursor -g -y")).toEqual([
      "claude",
      ...shared,
    ]);
    for (const options of [
      "-a claude-code",
      "--agent=claude-code",
      "--agent claude-code && codex login",
      "--agent claude-code # or codex",
      "\\\n  --agent claude-code",
    ]) {
      expect(offeredTo(options)).toEqual(["claude"]);
    }
    expect(offeredTo("-a claude-code -a continue")).toEqual([
      "claude",
      "continue",
    ]);
    for (const options of ["", "--agent '*'"]) {
      expect(offeredTo(options)).toEqual(["claude", ...shared, "continue"]);
    }
  });
  it("preserves original assets and matches CLI aliases", () => {
    expect(forInstallPlatform(demo, "")).toBe(demo);
    expect(forInstallPlatform(demo, "claude")).toMatchObject(demo);
    // The Claude app takes the address of a server, not a config.
    expect(forInstallPlatform(demo, "claude-desktop")).toMatchObject({
      installCommand: "",
      configSnippet: endpoint,
      setupNote: expect.stringContaining("open Connectors"),
    });
    expect(forInstallPlatform(demo, "unknown")).toMatchObject({
      installCommand: "",
      configSnippet: "",
    });
    for (const platform of ["gemini", "codex"]) {
      const command = platform + " mcp add demo";
      const input = { ...demo, installCommand: command };
      expect(forInstallPlatform(input, platform).installCommand).toBe(command);
      expect(forInstallPlatform(input, "claude-code").installCommand).toBe("");
    }
  });
  it("gives Codex every server that it can run, and a command where that is all", () => {
    const setup = (mcpServers: object, more = {}) =>
      forInstallPlatform(
        { ...demo, ...more, configSnippet: JSON.stringify({ mcpServers }) },
        "codex",
      );
    for (const [servers, line, command] of [
      [
        { demo: { command: "local-server" } },
        'command = "local-server"',
        "codex mcp add demo -- local-server",
      ],
      [
        { demo: { ...config, url: "http://localhost:3000" } },
        'url = "http://localhost:3000"',
        "codex mcp add demo --url http://localhost:3000",
      ],
      [{ demo: config, other: config }, "[mcp_servers.other]", codexCommand],
      // The command has no option for a header.
      [
        { demo: { ...config, headers: { Example: "value" } } },
        'http_headers = { "Example" = "value" }',
        "",
      ],
      // Codex knows no SSE.
      [{ demo: { ...config, type: "sse" } }, "", ""],
    ] as [object, string, string][]) {
      const { configSnippet, installCommand } = setup(servers);
      expect(configSnippet).toContain(line);
      expect(installCommand.split("\n")[0]).toBe(command);
      if (!line) expect(configSnippet).toBe("");
    }
  });
  it("has the command that writes an agent or a rule", async () => {
    const rule = {
      category: "rules",
      slug: "reviews",
      title: "Reviews",
      body: "Review with care.",
      installable: false,
      platforms: ["claude-code", "codex", "cursor", "windsurf"],
    };
    const command =
      "npx -y @heyclaude/mcp install rules/reviews --client cursor --write";
    expect(forInstallPlatform(rule, "cursor")).toMatchObject({
      installable: true,
      installCommand: command,
    });
    // Gemini CLI has no file for a rule.
    expect(forInstallPlatform(rule, "gemini").installCommand).toBe("");
    const { recommendations } = await recommendForTask(
      { task: "reviews", category: "rules", platform: "cursor" },
      options(rule),
    );
    expect(recommendations[0].install).toMatchObject({
      installable: true,
      installCommand: command,
    });
  });
  it("has nothing for an app that the server does not support", () => {
    const input = { ...demo, supportedPlatforms: ["claude-code", "codex"] };
    const setup = (platform: string) => forInstallPlatform(input, platform);
    expect(setup("codex").configSnippet).toBe(toml);
    expect(setup("claude-code").configSnippet).toBe(demo.configSnippet);
    for (const platform of [
      ...["cursor", "vscode", "devin", "gemini", "zed", "claude-desktop"],
    ])
      expect(setup(platform), platform).toMatchObject({
        configSnippet: "",
        installCommand: "",
      });
    const app = { ...input, supportedPlatforms: ["claude-desktop"] };
    expect(forInstallPlatform(app, "claude-code").configSnippet).toBe("");
    expect(forInstallPlatform(app, "claude-desktop").configSnippet).toBe(
      endpoint,
    );
  });
});
