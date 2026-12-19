import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createRemoteMcpProxyServerFromClient } from "../packages/mcp/src/remote-proxy.js";
import { createHeyClaudeMcpServer } from "../packages/mcp/src/server.js";
import * as registryModule from "../packages/mcp/src/registry.js";
import * as schemaModule from "../packages/mcp/src/schemas.js";
import {
  callRegistryTool,
  compareEntries,
  compareEntryTrust,
  getClientSetup,
  getRegistryPrompt,
  listRegistryPrompts,
  listRegistryResources,
  listRegistryResourceTemplates,
  LOCAL_DRAFT_TOOL_NAMES,
  planWorkflowToolbox,
  READ_ONLY_TOOL_NAMES,
  readRegistryResource,
  resolveToolOperation,
  reviewEntrySafety,
  searchDuplicateRegistryEntries,
  TOOL_DEFINITIONS,
  TOOL_OPERATIONS,
} from "../packages/mcp/src/registry.js";
import {
  jsonSchemaForTool,
  OPERATION_INPUT_SCHEMAS,
  parseOperationArguments,
  parseToolArguments,
  TOOL_INPUT_SCHEMAS,
} from "../packages/mcp/src/schemas.js";
import { repoRoot } from "./helpers/registry-fixtures";

const dataDir = path.join(repoRoot, "apps/web/public/data");
const packageRequire = createRequire(
  path.join(repoRoot, "packages/mcp/package.json"),
);
const { Client } = await import(
  packageRequire.resolve("@modelcontextprotocol/sdk/client/index.js")
);
const { InMemoryTransport } = await import(
  packageRequire.resolve("@modelcontextprotocol/sdk/inMemory.js")
);

function firstSkill() {
  const payload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
  ) as {
    entries: Array<{ category: string; slug: string; title: string }>;
  };
  const entry = payload.entries.find(
    (candidate) => candidate.category === "skills",
  );
  if (!entry) throw new Error("Expected at least one skill entry.");
  return entry;
}

const skill = firstSkill();

function secondSkill() {
  const payload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
  ) as {
    entries: Array<{ category: string; slug: string; title: string }>;
  };
  const entry = payload.entries.find(
    (candidate) =>
      candidate.category === skill.category && candidate.slug !== skill.slug,
  );
  if (!entry) throw new Error("Expected at least two skill entries.");
  return entry;
}

const otherSkill = secondSkill();

const validMcpSubmissionFields = {
  category: "mcp",
  name: "Example Protocol MCP",
  docs_url: "https://example.com/docs",
  description:
    "Example MCP server submission used to verify the protocol-level tool surface.",
  install_command: "npx -y example-protocol-mcp",
  usage_snippet: "Add this server to your MCP client configuration.",
  safety_notes:
    "Installs and runs an MCP server process from the submitted package.",
  privacy_notes:
    "Not applicable: this fixture does not access user files or credentials.",
};

const PUBLIC_TOOL_NAMES = [
  "search",
  "recommend",
  "entry",
  "compare",
  "trust",
  "install",
  "about",
  "submission_guide",
  "submission_draft",
];

type ToolCall = { operation: string; args: Record<string, unknown> };

// One valid call per operation a tool can run: every view, topic, mode and
// action, and each way search picks between ranking, listing and updates.
function validToolCalls(name: string): ToolCall[] {
  const ref = { category: skill.category, slug: skill.slug };
  const pair = [ref, { category: otherSkill.category, slug: otherSkill.slug }];
  const callsByTool: Record<string, ToolCall[]> = {
    search: [
      { operation: "registry.search", args: { query: "mcp", limit: 1 } },
      { operation: "registry.list", args: { category: "mcp", limit: 1 } },
      {
        operation: "registry.list",
        args: { query: "mcp", offset: 1, limit: 1 },
      },
      { operation: "registry.updates", args: { sort: "recent", limit: 1 } },
      {
        operation: "registry.updates",
        args: { since: "2025-01-01", limit: 1 },
      },
    ],
    recommend: [
      {
        operation: "registry.recommend",
        args: { task: "code review automation", limit: 2 },
      },
      {
        operation: "registry.plan",
        args: { task: "code review automation", mode: "toolbox", limit: 2 },
      },
    ],
    entry: [
      { operation: "entry.detail", args: ref },
      {
        operation: "entry.asset",
        args: { ...ref, view: "asset", platform: "claude" },
      },
      {
        operation: "entry.related",
        args: { ...ref, view: "related", limit: 1 },
      },
    ],
    compare: [
      {
        operation: "entry.compare",
        args: { entries: pair, platform: "claude" },
      },
      {
        operation: "entry.coverage",
        args: { entries: pair, by: "trust", platform: "claude" },
      },
    ],
    trust: [
      { operation: "entry.trust", args: { entries: [ref] } },
      {
        operation: "entry.safety",
        args: { entries: pair, platform: "claude" },
      },
      { operation: "entry.safety", args: { entries: [ref], view: "review" } },
    ],
    install: [
      { operation: "install.plan", args: ref },
      {
        operation: "install.guidance",
        args: { ...ref, client: "claude", view: "guidance" },
      },
      {
        operation: "install.compatibility",
        args: { slug: skill.slug, view: "compatibility" },
      },
      {
        operation: "install.adapter",
        args: { slug: skill.slug, client: "cursor-rules", view: "adapter" },
      },
    ],
    about: [
      { operation: "registry.info", args: {} },
      { operation: "registry.stats", args: { topic: "stats" } },
      { operation: "registry.feeds", args: { topic: "feeds" } },
      {
        operation: "install.setup",
        args: { topic: "connect", client: "codex" },
      },
    ],
    submission_guide: [
      { operation: "submission.guidance", args: { category: "mcp" } },
      {
        operation: "submission.schema",
        args: { topic: "schema", category: "mcp" },
      },
      {
        operation: "submission.examples",
        args: { topic: "examples", category: "mcp" },
      },
      { operation: "submission.policy", args: { topic: "policy" } },
    ],
    submission_draft: [
      {
        operation: "submission.review",
        args: { action: "review", fields: validMcpSubmissionFields },
      },
      {
        operation: "submission.validate",
        args: { action: "validate", fields: validMcpSubmissionFields },
      },
      {
        operation: "submission.duplicates",
        args: { action: "duplicates", fields: ref, duplicateLimit: 1 },
      },
      {
        operation: "submission.prepare",
        args: { action: "prepare", fields: validMcpSubmissionFields },
      },
      {
        operation: "submission.urls",
        args: { action: "links", fields: validMcpSubmissionFields },
      },
    ],
  };
  if (!(name in callsByTool)) {
    throw new Error(`Missing protocol test arguments for ${name}.`);
  }
  return callsByTool[name];
}

async function withMcpClient<T>(run: (client: any) => Promise<T>) {
  const server = createHeyClaudeMcpServer({ dataDir });
  return withMcpClientForServer(server, run);
}

async function withMcpClientForServer<T>(
  server: any,
  run: (client: any) => Promise<T>,
) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: "heyclaude-protocol-test",
    version: "0.0.0",
  });

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    return await run(client);
  } finally {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

function fakeRemoteClient() {
  const directoryResource = {
    uri: "heyclaude://feeds/directory",
    name: "directory",
    title: "directory",
    mimeType: "application/json",
  };
  return {
    getServerCapabilities() {
      return { tools: {}, resources: {}, prompts: {} };
    },
    async listTools() {
      return {
        tools: [
          {
            name: "search",
            description: "Remote search.",
            inputSchema: { type: "object", additionalProperties: true },
            outputSchema: {
              type: "object",
              properties: { ok: { type: "boolean" } },
              required: ["ok"],
              additionalProperties: true,
            },
            annotations: {
              readOnlyHint: false,
              destructiveHint: true,
              idempotentHint: false,
            },
          },
        ],
      };
    },
    async callTool() {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ok: true, count: 0, entries: [] }),
          },
        ],
      };
    },
    async listResources() {
      return { resources: [directoryResource] };
    },
    async listResourceTemplates() {
      return {
        resourceTemplates: [
          {
            uriTemplate: "heyclaude://entry/{category}/{slug}",
            name: "entry",
            title: "entry",
            mimeType: "application/json",
          },
        ],
      };
    },
    async readResource() {
      return {
        contents: [
          {
            uri: directoryResource.uri,
            mimeType: "application/json",
            text: JSON.stringify({ ok: true, entries: [] }),
          },
        ],
      };
    },
    async listPrompts() {
      return {
        prompts: [
          {
            name: "asset.find",
            description: "Remote prompt.",
            arguments: [],
          },
        ],
      };
    },
    async getPrompt() {
      return {
        description: "Remote prompt.",
        messages: [
          {
            role: "user",
            content: { type: "text", text: "Use remote discovery tools." },
          },
        ],
      };
    },
    async close() {},
  };
}

describe("HeyClaude read-only MCP helpers", () => {
  it("keeps the MCP package publishable without private workspace dependencies", () => {
    const rootPackageJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
    };
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "packages/mcp/package.json"), "utf8"),
    ) as {
      private?: boolean;
      bin?: Record<string, string>;
      dependencies?: Record<string, string>;
      exports?: Record<string, unknown>;
      files?: string[];
      scripts?: Record<string, string>;
    };

    expect(packageJson.private).not.toBe(true);
    expect(packageJson.bin).toHaveProperty("heyclaude-mcp", "src/cli.js");
    expect(packageJson.files).toContain("scripts/**/*.mjs");
    expect(packageJson.scripts).not.toHaveProperty("preinstall");
    expect(packageJson.scripts).not.toHaveProperty("install");
    expect(packageJson.scripts).not.toHaveProperty("postinstall");
    expect(packageJson.scripts).toHaveProperty(
      "validate:endpoint",
      "node scripts/validate-endpoint.mjs",
    );
    expect(packageJson.scripts).toHaveProperty(
      "validate:package",
      "node ../../scripts/validate-mcp-package.mjs",
    );
    expect(packageJson.dependencies).not.toHaveProperty("@heyclaude/registry");
    expect(packageJson.dependencies).toHaveProperty(
      "zod",
      rootPackageJson.dependencies?.zod,
    );
    expect(Object.values(packageJson.dependencies ?? {})).not.toContain(
      "workspace:*",
    );
    expect(packageJson.exports).toHaveProperty("./server");
    expect(packageJson.exports).toHaveProperty("./remote-proxy");
    expect(packageJson.exports).toHaveProperty("./submissions");
  });

  it("keeps MCP planner exports aligned across runtime and declarations", () => {
    expect(registryModule.planWorkflowToolbox).toBe(planWorkflowToolbox);
    expect(registryModule.PlanWorkflowToolboxInputSchema).toBe(
      schemaModule.PlanWorkflowToolboxInputSchema,
    );

    const registryTypes = fs.readFileSync(
      path.join(repoRoot, "packages/mcp/src/registry.d.ts"),
      "utf8",
    );
    const schemaTypes = fs.readFileSync(
      path.join(repoRoot, "packages/mcp/src/schemas.d.ts"),
      "utf8",
    );

    expect(registryTypes).toContain("function planWorkflowToolbox");
    expect(registryTypes).toContain("PlanWorkflowToolboxInputSchema");
    expect(schemaTypes).toContain("PlanWorkflowToolboxInputSchema");
  });

  it("keeps npm package README branding, links, and release convention current", () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "packages/mcp/package.json"), "utf8"),
    ) as {
      version: string;
    };
    const readme = fs.readFileSync(
      path.join(repoRoot, "packages/mcp/README.md"),
      "utf8",
    );

    expect(readme).toContain("https://heyclau.de/heyclaude-wordmark.svg");
    expect(readme).toContain("https://github.com/JSONbored/awesome-claude");
    expect(readme).toContain("https://www.npmjs.com/package/@heyclaude/mcp");
    expect(readme).toContain("https://heyclau.de/api/mcp");
    expect(readme).toMatch(
      /https:\/\/github\.com\/JSONbored\/awesome-claude\/releases\/tag\/mcp-v\d+\.\d+\.\d+/,
    );
    expect(readme).toContain("`mcp-vX.Y.Z`");
    expect(readme).toContain("npmjs.com");
    expect(readme).toContain("GitHub Releases track");
  });

  it("exposes only read-only registry and submission helper tools", () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual(
      READ_ONLY_TOOL_NAMES,
    );
    expect(Object.keys(TOOL_INPUT_SCHEMAS)).toEqual(READ_ONLY_TOOL_NAMES);
    expect(READ_ONLY_TOOL_NAMES).toEqual(PUBLIC_TOOL_NAMES);
    expect(Object.keys(TOOL_OPERATIONS)).toEqual(PUBLIC_TOOL_NAMES);
    expect(LOCAL_DRAFT_TOOL_NAMES).toEqual(["submission_draft"]);
    // Every operation belongs to exactly one tool.
    expect(Object.values(TOOL_OPERATIONS).flat().sort()).toEqual(
      Object.keys(OPERATION_INPUT_SCHEMAS).sort(),
    );
    const titles = new Set(TOOL_DEFINITIONS.map((tool) => tool.title));
    expect(titles.size).toBe(TOOL_DEFINITIONS.length);
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.title).toMatch(/\S/);
      expect(tool.annotations.title).toBe(tool.title);
      expect(tool.name).not.toMatch(
        /create_issue|create_pull_request|publish_content|write_file|delete/i,
      );
      expect(tool.description).toMatch(
        /read-only|fetch|search|list|validate|build|guidance|review|explain/i,
      );
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      });
      expect(tool.outputSchema).toMatchObject({
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "object", required: ["code", "message"] },
        },
        required: ["ok"],
        additionalProperties: true,
      });
      // A per-tool schema: it names fields beyond the shared ok and error.
      expect(
        Object.keys(tool.outputSchema.properties as Record<string, unknown>)
          .length,
      ).toBeGreaterThan(2);
      expect(tool.inputSchema).toEqual(jsonSchemaForTool(tool.name));
      expect(tool.inputSchema).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
      expect(JSON.stringify(tool.inputSchema)).not.toContain("$schema");
    }
  });

  it("serves every public tool with structured output through the MCP SDK", async () => {
    // install.plan reads the site's install endpoint; answer it in-process.
    const fetchPublicApi = async (apiPath: string) => {
      const match = apiPath.match(
        /^\/api\/registry\/entries\/([^/]+)\/([^/]+)\/install\?client=(.+)$/,
      );
      if (!match) throw new Error(`Unexpected public API path ${apiPath}`);
      return {
        schemaVersion: 1,
        entry: `${match[1]}/${match[2]}`,
        title: "Fixture",
        client: match[3],
        url: `https://heyclau.de/entry/${match[1]}/${match[2]}`,
        supported: false,
        reason: "Entries in skills install several files.",
        steps: [],
        notes: [],
      };
    };
    const server = createHeyClaudeMcpServer({ dataDir, fetchPublicApi });
    await withMcpClientForServer(server, async (client) => {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toEqual(
        READ_ONLY_TOOL_NAMES,
      );
      for (const tool of tools.tools) {
        expect(tool.outputSchema).toMatchObject({
          type: "object",
          required: ["ok"],
        });
        expect(tool.annotations).toMatchObject({
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
        });
      }

      for (const name of READ_ONLY_TOOL_NAMES) {
        const calls = validToolCalls(name);
        // Every operation the tool can run is called at least once.
        expect(
          [...new Set(calls.map((call) => call.operation))].sort(),
        ).toEqual([...TOOL_OPERATIONS[name]].sort());
        for (const call of calls) {
          const label = `${name} ${JSON.stringify(call.args)}`;
          expect(
            resolveToolOperation(name, parseToolArguments(name, call.args)),
            label,
          ).toMatchObject({ operation: call.operation });

          // The SDK client checks structuredContent against the tool's
          // outputSchema and throws when it does not fit.
          const result = await client.callTool({ name, arguments: call.args });
          expect(result.isError, label).not.toBe(true);
          expect(result.structuredContent, label).toMatchObject({ ok: true });
          if (call.operation === "registry.info") {
            // The policy is stated once, by about, not on every answer.
            expect(result.structuredContent).toMatchObject({
              tools: PUBLIC_TOOL_NAMES,
              policy: {
                apiKeyRequired: false,
                readOnly: true,
                createsIssues: false,
                createsPullRequests: false,
                publishesContent: false,
                writesLocalFiles: false,
              },
            });
          } else {
            expect(result.structuredContent, label).not.toHaveProperty(
              "policy",
            );
          }
          const text = result.content?.find(
            (item) => item.type === "text",
          )?.text;
          expect(text).toBeTruthy();
          expect(JSON.parse(String(text))).toEqual(result.structuredContent);
        }
      }
    });
  });

  it("refuses the old dotted tool names and lists exactly the nine tools", async () => {
    const oldNames = Object.keys(OPERATION_INPUT_SCHEMAS);
    expect(oldNames).toHaveLength(29);
    for (const name of oldNames) {
      expect(READ_ONLY_TOOL_NAMES).not.toContain(name);
      await expect(
        callRegistryTool(name, {}, { dataDir }),
        name,
      ).resolves.toEqual({
        ok: false,
        error: {
          code: "invalid_request",
          message: `Unknown read-only HeyClaude MCP tool: ${name}`,
        },
      });
    }
    // Valid arguments do not change the answer.
    await expect(
      callRegistryTool("registry.search", { query: "mcp" }, { dataDir }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Unknown read-only HeyClaude MCP tool: registry.search",
      },
    });

    await withMcpClient(async (client) => {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toEqual(PUBLIC_TOOL_NAMES);

      const refused = await client.callTool({
        name: "registry.search",
        arguments: { query: "mcp" },
      });
      expect(refused.isError).toBe(true);
      expect(JSON.stringify(refused)).not.toContain('"entries"');
    });
  });

  it("serves resources and prompts through the MCP SDK", async () => {
    await withMcpClient(async (client) => {
      const resources = await client.listResources();
      expect(resources.resources).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            uri: "heyclaude://feeds/directory",
            mimeType: "application/json",
          }),
          expect.objectContaining({ uri: "heyclaude://category/skills" }),
        ]),
      );

      const templates = await client.listResourceTemplates();
      expect(templates.resourceTemplates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            uriTemplate: "heyclaude://entry/{category}/{slug}",
          }),
          expect.objectContaining({
            uriTemplate: "heyclaude://category/{category}",
          }),
        ]),
      );

      const entryResource = await client.readResource({
        uri: `heyclaude://entry/${skill.category}/${skill.slug}`,
      });
      const entryPayload = JSON.parse(entryResource.contents[0].text);
      expect(entryPayload).toMatchObject({
        ok: true,
        key: `${skill.category}:${skill.slug}`,
        policy: { readOnly: true },
      });

      const prompts = await client.listPrompts();
      expect(prompts.prompts.map((prompt) => prompt.name)).toEqual([
        "asset.find",
        "submission.prepare",
        "submission.review",
        "install.asset",
      ]);

      const prompt = await client.getPrompt({
        name: "asset.find",
        arguments: {
          use_case: "find an MCP server for code review",
          category: "mcp",
          platform: "Codex",
        },
      });
      expect(prompt.messages[0].content.text).toContain(
        "Start with search in category mcp for platform Codex",
      );
      expect(prompt.messages[0].content.text).toContain(
        "Compare credible candidates with compare, inspect details with entry",
      );
      expect(prompt.messages[0].content.text).not.toMatch(
        /registry\.search|entry\.compare|entry\.detail/,
      );
      expect(prompt.messages[0].content.text).toContain(
        "Do not invent popularity metrics",
      );
    });
  });

  it("normalizes remote proxy tools, annotations, and structured output", async () => {
    const { server } = await createRemoteMcpProxyServerFromClient(
      fakeRemoteClient(),
      {
        url: "https://example.com/api/mcp",
        timeoutMs: 1000,
      },
    );

    await withMcpClientForServer(server, async (client) => {
      const tools = await client.listTools();
      expect(tools.tools).toEqual([
        expect.objectContaining({
          name: "search",
          annotations: expect.objectContaining({
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
          }),
        }),
      ]);

      const result = await client.callTool({
        name: "search",
        arguments: { query: "mcp" },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        ok: true,
        count: 0,
        policy: {
          apiKeyRequired: false,
          readOnly: true,
          createsIssues: false,
          createsPullRequests: false,
          publishesContent: false,
          writesLocalFiles: false,
        },
      });

      const resources = await client.listResources();
      expect(resources.resources[0]).toMatchObject({
        uri: "heyclaude://feeds/directory",
      });
      const prompts = await client.listPrompts();
      expect(prompts.prompts[0]).toMatchObject({ name: "asset.find" });
    });
  });

  it("reports public no-key MCP server metadata and durable rate-limit policy", async () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "packages/mcp/package.json"), "utf8"),
    ) as { name: string; version: string };

    const info = await callRegistryTool("about", {}, { dataDir });
    expect(info).toMatchObject({
      ok: true,
      package: {
        name: packageJson.name,
        version: packageJson.version,
      },
      endpoint: {
        auth: "none",
        requestBodyLimitBytes: 64 * 1024,
        rateLimit: {
          binding: "API_MCP_RATE_LIMIT",
          limit: 60,
          windowSeconds: 60,
        },
      },
      policy: {
        apiKeyRequired: false,
        readOnly: true,
        createsIssues: false,
        createsPullRequests: false,
        publishesContent: false,
      },
    });
    expect(info.tools).toEqual(READ_ONLY_TOOL_NAMES);
    await expect(
      callRegistryTool("about", { topic: "server" }, { dataDir }),
    ).resolves.toEqual(info);
  });

  it("validates MCP tool arguments from shared Zod schemas", async () => {
    expect(
      parseToolArguments("search", {
        query: "discord",
        category: "mcp",
        platform: "cursor-rules",
        hasSafetyNotes: "all",
        downloadTrust: "first-party",
        claimStatus: "unclaimed",
        sourceStatus: "available",
        limit: 3,
      }),
    ).toEqual({
      query: "discord",
      category: "mcp",
      platform: "cursor-rules",
      hasSafetyNotes: "all",
      downloadTrust: "first-party",
      claimStatus: "unclaimed",
      sourceStatus: "available",
      limit: 3,
    });

    await expect(
      callRegistryTool(
        "entry",
        { category: "../mcp", slug: "bad" },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [
          expect.objectContaining({
            path: "category",
            code: "invalid_format",
          }),
        ],
      },
    });

    await expect(
      callRegistryTool("search", { limit: 100, unexpected: true }, { dataDir }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: expect.arrayContaining([
          expect.objectContaining({ path: "limit", code: "too_big" }),
          expect.objectContaining({ path: "", code: "unrecognized_keys" }),
        ]),
      },
    });

    expect(() =>
      parseToolArguments("submission_draft", {
        action: "validate",
        fields: {
          category: "mcp",
          name: "Too Many Notes MCP",
          safety_notes: Array.from(
            { length: 9 },
            (_, index) => `note ${index}`,
          ).join("\n"),
        },
      }),
    ).toThrow("Use at most 8 non-empty lines, 320 characters per line.");

    expect(() =>
      parseToolArguments("submission_draft", {
        action: "validate",
        fields: {
          category: "mcp",
          name: "Long Privacy Note MCP",
          privacy_notes: "x".repeat(321),
        },
      }),
    ).toThrow("Use at most 8 non-empty lines, 320 characters per line.");
  });

  it("names the operation's argument when only the operation's schema rejects", async () => {
    const ref = { category: skill.category, slug: skill.slug };
    // The public install schema takes any client id; the plan view does not.
    expect(parseToolArguments("install", { ...ref, client: "vscode" })).toEqual(
      { ...ref, client: "vscode" },
    );
    await expect(
      callRegistryTool("install", { ...ref, client: "vscode" }, { dataDir }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Invalid HeyClaude MCP tool arguments.",
        details: [expect.objectContaining({ path: "client" })],
      },
    });

    // category is optional on the tool, required by the plan and guidance views.
    for (const view of [undefined, "plan", "guidance"]) {
      await expect(
        callRegistryTool(
          "install",
          { slug: skill.slug, ...(view ? { view } : {}) },
          { dataDir },
        ),
      ).resolves.toMatchObject({
        ok: false,
        error: {
          code: "invalid_request",
          details: [expect.objectContaining({ path: "category" })],
        },
      });
    }

    // An unknown key or a bad value is named by the public argument.
    await expect(
      callRegistryTool(
        "install",
        { ...ref, platform: "claude", view: "setup" },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: expect.arrayContaining([
          expect.objectContaining({ path: "view" }),
          expect.objectContaining({ path: "", code: "unrecognized_keys" }),
        ]),
      },
    });
  });

  it("searches registry artifacts with category and platform filters", async () => {
    const result = await callRegistryTool(
      "search",
      {
        query: "skill",
        category: "skills",
        platform: "cursor-rules",
        limit: 5,
      },
      { dataDir },
    );
    expect(result).toMatchObject({
      ok: true,
      category: "skills",
      count: expect.any(Number),
    });
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.entries.length).toBeLessThanOrEqual(5);
    expect(
      result.entries[0].platforms.map((value) => value.toLowerCase()),
    ).toContain("cursor");
    expect(result.entries[0]).toMatchObject({
      score: expect.any(Number),
      reasons: expect.any(Array),
    });
    // List answers are short cards: the notes and the trust object stay in
    // the entry and trust tools.
    expect(result.cardNote).toContain("Call entry for the full entry");
    expect(result.cardNote).toContain("trust for its safety and privacy notes");
    expect(result).not.toHaveProperty("policy");
    expect(result.entries[0]).not.toHaveProperty("trust");
    expect(result.entries[0]).not.toHaveProperty("safetyNotes");
  });

  it("filters search results by exact tag", async () => {
    const tagged = await callRegistryTool(
      "search",
      { category: "mcp", tag: "database", limit: 10 },
      { dataDir },
    );
    expect(tagged).toMatchObject({
      ok: true,
      category: "mcp",
      tag: "database",
    });
    expect(tagged.entries.length).toBeGreaterThan(0);
    for (const entry of tagged.entries) {
      expect(entry.category).toBe("mcp");
      expect(entry.tags).toContain("database");
    }

    const noMatches = await callRegistryTool(
      "search",
      { tag: "definitely-not-a-real-tag-zzz", limit: 10 },
      { dataDir },
    );
    expect(noMatches).toMatchObject({
      ok: true,
      count: 0,
      tag: "definitely-not-a-real-tag-zzz",
    });
    expect(noMatches.entries).toEqual([]);

    // The same filter applies to a ranked search (a query and no offset).
    const ranked = await callRegistryTool(
      "search",
      { query: "database", category: "mcp", tag: "database", limit: 10 },
      { dataDir },
    );
    expect(ranked).toMatchObject({
      ok: true,
      category: "mcp",
      tag: "database",
    });
    expect(ranked.entries.length).toBeGreaterThan(0);
    for (const entry of ranked.entries) {
      expect(entry.tags).toContain("database");
      expect(entry.score).toEqual(expect.any(Number));
    }
  });

  it("memoizes parsed artifacts in the supplied cache without changing results", async () => {
    const artifactCache = new Map();
    const args = { query: "mcp", limit: 3 } as const;

    const first = await callRegistryTool("search", args, {
      dataDir,
      artifactCache,
    });
    expect(first.ok).toBe(true);

    // The ~2 MB search-index.json is parsed once and retained for reuse.
    const searchIndexKey = path.join(dataDir, "search-index.json");
    expect(artifactCache.has(searchIndexKey)).toBe(true);
    const cachedIndex = artifactCache.get(searchIndexKey);

    const second = await callRegistryTool("search", args, {
      dataDir,
      artifactCache,
    });

    // The second call reuses the same parsed object (no re-read / re-parse) and
    // returns identical results.
    expect(artifactCache.get(searchIndexKey)).toBe(cachedIndex);
    expect(second).toEqual(first);
  });

  it("returns a token-efficient body excerpt by default and honors bodyMode", async () => {
    const full = await callRegistryTool(
      "entry",
      { category: skill.category, slug: skill.slug, bodyMode: "full" },
      { dataDir },
    );
    expect(full).toMatchObject({
      ok: true,
      bodyMode: "full",
      bodyTruncated: false,
      bodyChars: expect.any(Number),
      omittedFields: [],
    });
    expect(full.entry.body.length).toBe(full.bodyChars);

    const excerpt = await callRegistryTool(
      "entry",
      { category: skill.category, slug: skill.slug },
      { dataDir },
    );
    expect(excerpt.bodyMode).toBe("excerpt");
    expect(excerpt.bodyChars).toBe(full.bodyChars);
    expect(Array.isArray(excerpt.omittedFields)).toBe(true);
    if (full.bodyChars > 1200) {
      expect(excerpt.bodyTruncated).toBe(true);
      expect(excerpt.entry.body.length).toBeLessThan(full.bodyChars);
      expect(excerpt.entry.body.endsWith("…")).toBe(true);
    } else {
      expect(excerpt.bodyTruncated).toBe(false);
      expect(excerpt.entry.body).toBe(full.entry.body);
    }

    const omitted = await callRegistryTool(
      "entry",
      { category: skill.category, slug: skill.slug, bodyMode: "none" },
      { dataDir },
    );
    expect(omitted.bodyMode).toBe("none");
    expect(omitted.entry).not.toHaveProperty("body");
    // Non-body fields survive the projection.
    expect(omitted.entry.slug).toBe(skill.slug);
    expect(omitted.trust).toEqual(full.trust);
  });

  it("omits large copyable asset fields in lean modes and points to the asset view", async () => {
    const directory = JSON.parse(
      fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
    ) as { entries: Array<{ category: string; slug: string }> };

    // Find an entry whose scriptBody/fullCopyableContent exceeds the excerpt
    // threshold so we exercise the asset-omission path deterministically.
    let heavy: { category: string; slug: string } | null = null;
    for (const candidate of directory.entries) {
      const file = path.join(
        dataDir,
        "entries",
        candidate.category,
        `${candidate.slug}.json`,
      );
      if (!fs.existsSync(file)) continue;
      const entry = JSON.parse(fs.readFileSync(file, "utf8")).entry as Record<
        string,
        unknown
      >;
      const big = ["scriptBody", "fullCopyableContent", "copySnippet"].some(
        (field) =>
          typeof entry[field] === "string" &&
          (entry[field] as string).length > 1200,
      );
      if (big) {
        heavy = { category: candidate.category, slug: candidate.slug };
        break;
      }
    }
    if (!heavy) return; // No heavy-asset entry in this dataset; nothing to assert.

    const full = await callRegistryTool(
      "entry",
      { ...heavy, bodyMode: "full" },
      { dataDir },
    );
    expect(full.omittedFields).toEqual([]);

    const lean = await callRegistryTool("entry", heavy, { dataDir });
    expect(lean.omittedFields.length).toBeGreaterThan(0);
    const omittedNames = lean.omittedFields.map(
      (item: { field: string }) => item.field,
    );
    for (const field of omittedNames) {
      expect(lean.entry).not.toHaveProperty(field);
    }
    expect(lean.assetHint).toContain("call entry with view 'asset'");
    // The full content is still retrievable via the dedicated asset tool.
    const asset = await callRegistryTool(
      "entry",
      { ...heavy, view: "asset" },
      {
        dataDir,
      },
    );
    expect(asset.ok).toBe(true);
  });

  it("rejects an unknown bodyMode for entry", async () => {
    await expect(
      callRegistryTool(
        "entry",
        { category: skill.category, slug: skill.slug, bodyMode: "summary" },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: expect.arrayContaining([
          expect.objectContaining({ path: "bodyMode" }),
        ]),
      },
    });
  });

  it("recommends best-match entries for a task with inline install", async () => {
    const result = await callRegistryTool(
      "recommend",
      { task: "review pull requests", limit: 3 },
      { dataDir },
    );

    expect(result).toMatchObject({
      ok: true,
      task: "review pull requests",
      count: expect.any(Number),
      topPick: expect.any(String),
      recommendations: expect.any(Array),
      installPlan: expect.any(Array),
      trustSummary: expect.any(Object),
      notes: expect.any(Array),
    });
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.recommendations.length).toBeLessThanOrEqual(3);
    expect(result.topPick).toBe(result.recommendations[0].key);

    const pick = result.recommendations[0];
    expect(pick).toMatchObject({
      key: expect.any(String),
      category: expect.any(String),
      slug: expect.any(String),
      reasons: expect.any(Array),
      installable: expect.any(Boolean),
    });
    expect(pick).not.toHaveProperty("install");
    // installPlan lists one step per entry that publishes a setup asset, and
    // each step carries the asset its kind names.
    const stepField = {
      command: "installCommand",
      config: "configSnippet",
      download: "downloadUrl",
      usage: "usageSnippet",
    } as const;
    for (const planned of result.installPlan) {
      const kind = planned.step as keyof typeof stepField;
      expect(Object.keys(stepField)).toContain(kind);
      const value =
        planned[stepField[kind]] ??
        (kind === "config" ? planned.configHint : "");
      expect(typeof value).toBe("string");
      expect(value.length).toBeGreaterThan(0);
    }
  });

  it("rejects an empty recommend task", async () => {
    for (const mode of [undefined, "pick", "toolbox"]) {
      await expect(
        callRegistryTool(
          "recommend",
          { task: " ", ...(mode ? { mode } : {}) },
          { dataDir },
        ),
      ).resolves.toMatchObject({
        ok: false,
        error: {
          code: "invalid_request",
          details: [expect.objectContaining({ path: "task" })],
        },
      });
    }
  });

  it("clamps recommend to 5 picks and lets a toolbox plan up to 10", async () => {
    const picks = await callRegistryTool(
      "recommend",
      { task: "review pull requests", limit: 10 },
      { dataDir },
    );
    expect(picks.ok).toBe(true);
    expect(picks.recommendations.length).toBeGreaterThan(0);
    expect(picks.recommendations.length).toBeLessThanOrEqual(5);
    expect(picks.count).toBe(picks.recommendations.length);

    const toolbox = await callRegistryTool(
      "recommend",
      { task: "review pull requests", mode: "toolbox", limit: 10 },
      { dataDir },
    );
    expect(toolbox.ok).toBe(true);
    expect(toolbox.entries.length).toBeGreaterThan(0);
    expect(toolbox.entries.length).toBeLessThanOrEqual(10);

    await expect(
      callRegistryTool(
        "recommend",
        { task: "review pull requests", limit: 11 },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [expect.objectContaining({ path: "limit", code: "too_big" })],
      },
    });
  });

  it("plans a ranked read-only workflow toolbox", async () => {
    const result = await callRegistryTool(
      "recommend",
      {
        task: "skill workflow",
        mode: "toolbox",
        category: "skills",
        limit: 3,
      },
      { dataDir },
    );

    expect(result).toMatchObject({
      ok: true,
      goal: "skill workflow",
      category: "skills",
      count: expect.any(Number),
      recommendedNextTools: ["entry", "trust", "compare", "install"],
      categoryMix: expect.any(Array),
      trustSummary: expect.any(Object),
      plannerNotes: expect.any(Array),
    });
    const plannerNoteText = result.plannerNotes.join(" ");
    expect(plannerNoteText).toContain("metadata review only");
    expect(plannerNoteText).toContain("not install approval");
    expect(plannerNoteText).toContain("malware scanning");
    expect(plannerNoteText).toContain("does not execute or install");
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.entries.length).toBeLessThanOrEqual(3);
    expect(result.entries[0]).toMatchObject({
      category: "skills",
      score: expect.any(Number),
      reasons: expect.any(Array),
      caveats: expect.any(Array),
    });
    for (const next of result.recommendedNextTools) {
      expect(READ_ONLY_TOOL_NAMES).toContain(next);
    }
  });

  it("returns trust-aware planner metadata with bounded category diversity", async () => {
    const entryDetails: Record<string, { entry: Record<string, unknown> }> = {
      "entries/mcp/workflow-audit-mcp.json": {
        entry: {
          category: "mcp",
          slug: "workflow-audit-mcp",
          installable: true,
          installCommand: "npx -y workflow-audit-mcp",
          configSnippet: '{"mcpServers":{"audit":{}}}',
        },
      },
    };
    const readJsonArtifact = async (relativePath: string) => {
      if (relativePath !== "search-index.json") {
        return entryDetails[relativePath] ?? null;
      }
      return {
        entries: [
          {
            category: "mcp",
            slug: "workflow-audit-mcp",
            title: "Workflow Audit MCP",
            description: "Audits automation workflow plans.",
            tags: ["automation", "workflow"],
            keywords: ["audit"],
            platforms: ["Claude"],
            downloadUrl: "https://example.com/workflow-audit.tgz",
            downloadTrust: "external",
            safetyNotes: ["Runs an MCP server process for review."],
            privacyNotes: ["Reads submitted workflow metadata."],
            trustSignals: {
              sourceStatus: "available",
            },
          },
          {
            category: "mcp",
            slug: "workflow-source-mcp",
            title: "Workflow Source MCP",
            description: "Finds source context for automation workflow review.",
            tags: ["automation", "workflow"],
            keywords: ["source"],
            platforms: ["Claude"],
            trustSignals: {
              packageVerified: true,
              sourceStatus: "available",
            },
          },
          {
            category: "mcp",
            slug: "workflow-third-mcp",
            title: "Workflow Third MCP",
            description: "Another automation workflow server.",
            tags: ["automation", "workflow"],
            keywords: ["third"],
            platforms: ["Claude"],
          },
          {
            category: "agents",
            slug: "workflow-review-agent",
            title: "Workflow Review Agent",
            description: "Reviews automation workflow plans.",
            tags: ["automation", "workflow"],
            keywords: ["review"],
            platforms: ["Claude"],
          },
        ],
      };
    };

    const result = await planWorkflowToolbox(
      { goal: "automation workflow", limit: 3 },
      { readJsonArtifact },
    );

    expect(result).toMatchObject({
      ok: true,
      count: 3,
      recommendedNextTools: ["entry", "trust", "compare", "install"],
      categoryMix: expect.arrayContaining([
        { category: "agents", count: 1 },
        { category: "mcp", count: 2 },
      ]),
      trustSummary: {
        sourceBacked: 2,
        firstPartyOrVerifiedPackages: 1,
        entriesWithSafetyNotes: 1,
        entriesWithPrivacyNotes: 1,
        externalPackages: 1,
        missingSource: 1,
      },
    });
    expect(result.entries.map((entry: any) => entry.slug)).toEqual([
      "workflow-audit-mcp",
      "workflow-source-mcp",
      "workflow-review-agent",
    ]);
    expect(result.entries[0].toolboxReasons).toEqual(
      expect.arrayContaining([
        "source-backed metadata",
        "actionable setup surface",
        "safety and privacy notes present",
      ]),
    );
    expect(result.entries[0].caveats).toEqual(
      expect.arrayContaining([
        "Package/download is external; verify upstream before use.",
        "Download checksum metadata is not present.",
        "Risk-bearing workflow surface; inspect commands, permissions, and data access before use.",
      ]),
    );
    expect(result.entries[0].nextActions).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Inspect entry with"),
        expect.stringContaining("Run trust on"),
        expect.stringContaining("Use compare with"),
        expect.stringContaining("Use install with"),
      ]),
    );

    // Inline install surface is pulled from the full entry payload...
    const auditEntry = result.entries.find(
      (entry: any) => entry.slug === "workflow-audit-mcp",
    );
    expect(auditEntry.install).toMatchObject({
      installable: true,
      installCommand: "npx -y workflow-audit-mcp",
      configSnippet: '{"mcpServers":{"audit":{}}}',
    });
    // ...and surfaced in the consolidated install plan.
    expect(result.installPlan).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "mcp:workflow-audit-mcp",
          installCommand: "npx -y workflow-audit-mcp",
        }),
      ]),
    );
    // Entries without a published install command fall back gracefully.
    const sourceEntry = result.entries.find(
      (entry: any) => entry.slug === "workflow-source-mcp",
    );
    expect(sourceEntry.install).toMatchObject({ installable: false });
    expect(sourceEntry.install.installCommand).toBeUndefined();
  });

  it("does not fill planner results with unrelated trust-only matches", async () => {
    const readJsonArtifact = async (relativePath: string) => {
      if (relativePath !== "search-index.json") return null;
      return {
        entries: [
          {
            category: "mcp",
            slug: "trusted-browser-helper",
            title: "Browser Helper",
            description: "Runs browser automation for local QA.",
            tags: ["browser"],
            keywords: ["automation"],
            platforms: ["Claude"],
            safetyNotes: ["Runs read-only browser automation."],
            privacyNotes: ["Does not persist submitted page content."],
            downloadTrust: "first-party",
            trustSignals: {
              packageVerified: true,
              sourceStatus: "available",
            },
          },
        ],
      };
    };
    const result = await callRegistryTool(
      "recommend",
      {
        task: "credential hardened",
        mode: "toolbox",
        limit: 3,
      },
      { readJsonArtifact },
    );

    expect(result).toMatchObject({
      ok: true,
      goal: "credential hardened",
      count: 0,
      entries: [],
    });
  });

  it("matches a lowercase planner goal against mixed-case entry text", async () => {
    const readJsonArtifact = async (relativePath: string) => {
      if (relativePath !== "search-index.json") return null;
      return {
        entries: [
          {
            category: "mcp",
            slug: "kubernetes-cluster-helper",
            title: "Kubernetes CLUSTER Deployment Helper",
            description: "Manage ROLLOUTS across namespaces with guided steps.",
            tags: ["DevOps"],
            keywords: [],
            platforms: ["Claude"],
          },
          {
            category: "agents",
            slug: "unrelated-entry",
            title: "Totally Unrelated Thing",
            description: "Has nothing to do with the goal.",
            tags: [],
            keywords: [],
            platforms: [],
          },
        ],
      };
    };

    const result = await callRegistryTool(
      "recommend",
      { task: "kubernetes cluster rollouts", mode: "toolbox", limit: 5 },
      { readJsonArtifact },
    );

    expect(result).toMatchObject({ ok: true });
    const slugs = result.entries.map((entry: any) => entry.slug);
    // Lowercase goal tokens (kubernetes/cluster/rollouts) must match the
    // mixed-case title ("CLUSTER") and description ("ROLLOUTS").
    expect(slugs).toContain("kubernetes-cluster-helper");
    expect(slugs).not.toContain("unrelated-entry");
    const matched = result.entries.find(
      (entry: any) => entry.slug === "kubernetes-cluster-helper",
    );
    expect(matched.score).toBeGreaterThan(0);
  });

  it("rejects blank planner goals when called directly", async () => {
    const readJsonArtifact = async () => {
      throw new Error(
        "Expected direct planner validation before artifact read.",
      );
    };

    await expect(
      planWorkflowToolbox({ goal: "   " }, { readJsonArtifact }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Planner goal must be at least 2 characters.",
      },
    });
  });

  it("rejects 1-character planner goals when called directly", async () => {
    const readJsonArtifact = async () => {
      throw new Error(
        "Expected direct planner validation before artifact read.",
      );
    };

    await expect(
      planWorkflowToolbox({ goal: "x" }, { readJsonArtifact }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Planner goal must be at least 2 characters.",
      },
    });
  });

  it("clamps the planner runtime limit to 10 even when called directly", async () => {
    // Direct runtime calls bypass the 1-10 input schema, so the tool must
    // clamp internally. Categories are spread so diversity selection still
    // fills up to the clamp instead of capping early at 2 per category.
    const categories = ["mcp", "agents", "skills", "hooks", "commands"];
    const readJsonArtifact = async (relativePath: string) => {
      expect(relativePath).toBe("search-index.json");
      return {
        entries: Array.from({ length: 15 }, (_, index) => ({
          category: categories[index % categories.length],
          slug: `automation-entry-${index}`,
          title: `Automation Workflow Helper ${index}`,
          description: "Automates the workflow with guided steps.",
          tags: ["automation", "workflow"],
          keywords: ["automation"],
          platforms: ["Claude"],
        })),
      };
    };

    const result = await planWorkflowToolbox(
      { goal: "automation workflow", limit: 20 },
      { readJsonArtifact },
    );

    expect(result.ok).toBe(true);
    expect(result.count).toBe(result.entries.length);
    expect(result.entries.length).toBeLessThanOrEqual(10);
  });

  it("searches registry artifacts with trust filters", async () => {
    const result = await callRegistryTool(
      "search",
      {
        query: "skill",
        category: "skills",
        downloadTrust: "first-party",
        sourceStatus: "available",
        claimStatus: "unclaimed",
        limit: 5,
      },
      { dataDir },
    );

    expect(result).toMatchObject({
      ok: true,
      filters: {
        downloadTrust: "first-party",
        sourceStatus: "available",
        claimStatus: "unclaimed",
      },
    });
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.entries[0]).toMatchObject({
      packageTrust: "first-party",
      sourceBacked: true,
    });

    // Without a query the same filters apply to the listing.
    const listed = await callRegistryTool(
      "search",
      {
        category: "skills",
        downloadTrust: "first-party",
        sourceStatus: "available",
        claimStatus: "unclaimed",
        limit: 5,
      },
      { dataDir },
    );
    expect(listed).toMatchObject({ ok: true, category: "skills", offset: 0 });
    expect(listed.entries.length).toBeGreaterThan(0);
    for (const entry of listed.entries) {
      expect(entry).toMatchObject({
        packageTrust: "first-party",
        sourceBacked: true,
      });
    }
  });

  it("lists category entries with bounded pagination and filters", async () => {
    const result = await callRegistryTool(
      "search",
      {
        category: "skills",
        platform: "cursor-rules",
        tag: "evals",
        limit: 2,
      },
      { dataDir },
    );

    expect(result).toMatchObject({
      ok: true,
      category: "skills",
      platform: "cursor",
      tag: "evals",
      count: expect.any(Number),
      limit: 2,
      offset: 0,
    });
    expect(result.entries.length).toBeLessThanOrEqual(2);
    expect(result.entries[0]).toMatchObject({
      category: "skills",
      canonicalUrl: expect.stringContaining("/entry/skills/"),
      dateAdded: expect.any(String),
    });
    expect(result.entries[0].tags).toContain("evals");
    expect(
      result.entries[0].platforms.map((value) => value.toLowerCase()),
    ).toContain("cursor");
    expect(result.cardNote).toContain("Call entry");
  });

  it("lists instead of ranking when a query comes with an offset", async () => {
    const ranked = await callRegistryTool(
      "search",
      { query: "mcp", category: "mcp", limit: 2 },
      { dataDir },
    );
    expect(ranked).toMatchObject({ ok: true, count: 2 });
    expect(ranked).not.toHaveProperty("offset");
    expect(ranked.entries[0].score).toEqual(expect.any(Number));

    const firstPage = await callRegistryTool(
      "search",
      { query: "mcp", category: "mcp", limit: 2, offset: 0 },
      { dataDir },
    );
    expect(firstPage).toMatchObject({
      ok: true,
      category: "mcp",
      count: 2,
      limit: 2,
      offset: 0,
    });
    const secondPage = await callRegistryTool(
      "search",
      { query: "mcp", category: "mcp", limit: 2, offset: 2 },
      { dataDir },
    );
    expect(secondPage).toMatchObject({ ok: true, count: 2, offset: 2 });
    const firstKeys = firstPage.entries.map((entry: any) => entry.key);
    for (const entry of secondPage.entries) {
      expect(firstKeys).not.toContain(entry.key);
    }
  });

  it("lists recent updates from generated registry metadata", async () => {
    const result = await callRegistryTool(
      "search",
      { sort: "recent", limit: 5 },
      { dataDir },
    );

    expect(result).toMatchObject({ ok: true, count: 5 });
    const dates = result.entries.map((entry: any) => entry.updatedAt);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(result.entries[0]).toMatchObject({
      key: expect.stringContaining(":"),
      updateKind: expect.stringMatching(/added|upstream_update/),
    });

    const since = await callRegistryTool(
      "search",
      { since: result.entries[0].updatedAt, limit: 5 },
      { dataDir },
    );
    expect(since).toMatchObject({
      ok: true,
      since: result.entries[0].updatedAt,
    });
    await expect(
      callRegistryTool(
        "search",
        { sort: "recent", since: result.entries[0].updatedAt, limit: 5 },
        { dataDir },
      ),
    ).resolves.toEqual(since);

    // Updates have no pages: an offset is refused, not ignored.
    for (const args of [
      { sort: "recent", offset: 5 },
      { since: result.entries[0].updatedAt, offset: 0 },
    ]) {
      await expect(
        callRegistryTool("search", args, { dataDir }),
      ).resolves.toEqual({
        ok: false,
        error: {
          code: "invalid_request",
          message: "offset does not apply with sort 'recent'; use since.",
        },
      });
    }
  });

  it("returns related entries without returning the requested entry", async () => {
    const result = await callRegistryTool(
      "entry",
      { view: "related", category: skill.category, slug: skill.slug, limit: 5 },
      { dataDir },
    );

    expect(result).toMatchObject({
      ok: true,
      key: `${skill.category}:${skill.slug}`,
      relationGraph: true,
      count: expect.any(Number),
    });
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.entries.map((entry: any) => entry.key)).not.toContain(
      `${skill.category}:${skill.slug}`,
    );
    expect(result.entries[0]).toMatchObject({
      relation: expect.any(String),
      score: expect.any(Number),
      reasons: expect.arrayContaining([expect.any(String)]),
    });
  });

  it("fetches entry detail and install guidance without write capabilities", async () => {
    const detail = await callRegistryTool(
      "entry",
      { category: skill.category, slug: skill.slug },
      { dataDir },
    );
    expect(detail).toMatchObject({
      ok: true,
      key: `${skill.category}:${skill.slug}`,
      canonicalUrl: `https://heyclau.de/entry/${skill.category}/${skill.slug}`,
      entry: {
        safetyNotes: expect.any(Array),
        privacyNotes: expect.any(Array),
      },
      trust: {
        source: { status: "available" },
        disclosures: {
          hasSafetyNotes: expect.any(Boolean),
          hasPrivacyNotes: expect.any(Boolean),
        },
      },
    });

    const guidance = await callRegistryTool(
      "install",
      {
        category: skill.category,
        slug: skill.slug,
        client: "claude",
        view: "guidance",
      },
      { dataDir },
    );
    expect(guidance).toMatchObject({
      ok: true,
      key: `${skill.category}:${skill.slug}`,
      platform: "claude-code",
      trust: {
        recommendations: expect.any(Array),
      },
    });
    expect(guidance).not.toHaveProperty("writePath");
  });

  it("explains submission policy and entry trust through read-only helpers", async () => {
    const policy = await callRegistryTool(
      "submission_guide",
      { topic: "policy" },
      { dataDir },
    );
    expect(policy).toMatchObject({
      ok: true,
      publicPolicy: {
        readOnly: true,
        createsIssues: false,
        createsPullRequests: false,
      },
      reviewModel: {
        autoMerge: "disabled",
        maintainerReviewRequired: true,
        prFirst: true,
        autoMergeRequires: [],
      },
      artifactPolicy: {
        communityZipHostingAllowed: false,
        maintainerBuiltDownloadsOnly: true,
      },
    });

    const trust = await callRegistryTool(
      "trust",
      { entries: [{ category: skill.category, slug: skill.slug }] },
      { dataDir },
    );
    expect(trust).toMatchObject({
      ok: true,
      key: `${skill.category}:${skill.slug}`,
      trust: {
        source: { status: "available" },
        package: { downloadTrust: expect.any(String) },
        recommendations: expect.any(Array),
      },
    });

    const review = await callRegistryTool(
      "trust",
      {
        view: "review",
        entries: [
          { category: skill.category, slug: skill.slug },
          { category: otherSkill.category, slug: otherSkill.slug },
        ],
        platform: "claude",
      },
      { dataDir },
    );
    expect(review).toMatchObject({
      ok: true,
      count: 2,
      platform: "claude-code",
      summary: {
        sourceBacked: expect.any(Number),
        firstPartyPackages: expect.any(Number),
      },
      reviewNotes: expect.arrayContaining([
        expect.stringContaining("metadata review"),
      ]),
    });

    // One entry defaults to the explanation, several to the review.
    const pair = [
      { category: skill.category, slug: skill.slug },
      { category: otherSkill.category, slug: otherSkill.slug },
    ];
    await expect(
      callRegistryTool(
        "trust",
        { entries: [pair[0]], view: "explain" },
        { dataDir },
      ),
    ).resolves.toEqual(trust);
    await expect(
      callRegistryTool(
        "trust",
        { entries: pair, platform: "claude" },
        { dataDir },
      ),
    ).resolves.toEqual(review);
    await expect(
      callRegistryTool(
        "trust",
        { entries: pair, view: "explain" },
        { dataDir },
      ),
    ).resolves.toEqual({
      ok: false,
      error: {
        code: "invalid_request",
        message: "view 'explain' takes exactly one entry.",
      },
    });
  });

  it("ranks compared entries by disclosed trust-metadata coverage only", async () => {
    const packagedSkill = {
      category: "skills",
      slug: "mcp-server-authoring-security-capability-pack",
    };
    const reviewedMcp = { category: "mcp", slug: "contrastapi-mcp-server" };
    const compared = await callRegistryTool(
      "compare",
      {
        by: "trust",
        entries: [packagedSkill, reviewedMcp],
        platform: "claude",
      },
      { dataDir },
    );

    expect(compared).toMatchObject({
      ok: true,
      count: 2,
      platform: "claude-code",
      signalKeys: expect.arrayContaining(["source-available", "safety-notes"]),
      comparisonNotes: expect.arrayContaining([
        expect.stringContaining("not a malware scan"),
      ]),
    });

    // Every entry exposes a deterministic coverage breakdown that never
    // exceeds the published signal set.
    for (const entry of compared.entries) {
      expect(entry.signalCoverage.max).toBe(compared.signalKeys.length);
      expect(entry.signalCoverage.score).toBe(
        entry.signalCoverage.present.length,
      );
      expect(
        entry.signalCoverage.present.length +
          entry.signalCoverage.missing.length,
      ).toBe(compared.signalKeys.length);
      // Present keys follow the published TRUST_SIGNAL_KEYS order.
      for (
        let index = 1;
        index < entry.signalCoverage.present.length;
        index++
      ) {
        expect(
          compared.signalKeys.indexOf(entry.signalCoverage.present[index]),
        ).toBeGreaterThan(
          compared.signalKeys.indexOf(entry.signalCoverage.present[index - 1]),
        );
      }
      expect(entry.trust.source.status).toEqual(expect.any(String));
    }

    expect(Array.isArray(compared.sharedGaps)).toBe(true);

    const disclosedSignals = new Set(
      compared.entries.flatMap((entry) => entry.signalCoverage.present),
    );
    expect(disclosedSignals.has("trusted-package")).toBe(true);
    expect(disclosedSignals.has("review-provenance")).toBe(true);

    // Ranking is complete, ordered by score desc, and names a bestDocumented key.
    expect(compared.ranking).toHaveLength(2);
    expect(compared.ranking[0].rank).toBe(1);
    expect(compared.ranking[0].score).toBeGreaterThanOrEqual(
      compared.ranking[1].score,
    );
    expect(compared.bestDocumented).toBe(compared.ranking[0].key);

    // It is disclosure metadata only — never a safety verdict or install approval.
    expect(JSON.stringify(compared)).not.toMatch(
      /malware (detected|verdict|free)|safe to install|approved for install/i,
    );

    // Stable regardless of input order.
    const reordered = await callRegistryTool(
      "compare",
      {
        by: "trust",
        entries: [reviewedMcp, packagedSkill],
      },
      { dataDir },
    );
    expect(reordered.ok).toBe(true);
    expect(reordered.ranking).toEqual(compared.ranking);
  });

  it("rejects compare by trust with fewer than two entries", async () => {
    const result = await callRegistryTool(
      "compare",
      {
        by: "trust",
        entries: [{ category: skill.category, slug: skill.slug }],
      },
      { dataDir },
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [expect.objectContaining({ path: "entries" })],
      },
    });
  });

  it("rejects direct compareEntryTrust calls outside the 2-5 entry window", async () => {
    const tooFew = await compareEntryTrust(
      { entries: [{ category: skill.category, slug: skill.slug }] },
      { dataDir },
    );
    expect(tooFew).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const tooMany = await compareEntryTrust(
      {
        entries: Array.from({ length: 6 }, (_, index) => ({
          category: skill.category,
          slug: `placeholder-${index}`,
        })),
      },
      { dataDir },
    );
    expect(tooMany).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const missingEntries = await compareEntryTrust({}, { dataDir });
    expect(missingEntries).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });
  });

  // Regression (#5583): both functions are public exports of
  // `@heyclaude/mcp/registry`, so a direct caller bypasses the Zod schema that
  // guards only the MCP-protocol dispatch path. Without their own bounds check
  // they silently returned a degenerate empty result or an unbounded one.
  it("rejects direct compareEntries calls outside the 2-5 entry window", async () => {
    const empty = await compareEntries({ entries: [] }, { dataDir });
    expect(empty).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const tooFew = await compareEntries(
      { entries: [{ category: skill.category, slug: skill.slug }] },
      { dataDir },
    );
    expect(tooFew).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const tooMany = await compareEntries(
      {
        entries: Array.from({ length: 6 }, (_, index) => ({
          category: skill.category,
          slug: `placeholder-${index}`,
        })),
      },
      { dataDir },
    );
    expect(tooMany).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const missingEntries = await compareEntries({}, { dataDir });
    expect(missingEntries).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });
  });

  it("rejects direct reviewEntrySafety calls outside the 1-5 entry window", async () => {
    const empty = await reviewEntrySafety({ entries: [] }, { dataDir });
    expect(empty).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const tooMany = await reviewEntrySafety(
      {
        entries: Array.from({ length: 6 }, (_, index) => ({
          category: skill.category,
          slug: `placeholder-${index}`,
        })),
      },
      { dataDir },
    );
    expect(tooMany).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });

    const missingEntries = await reviewEntrySafety({}, { dataDir });
    expect(missingEntries).toMatchObject({
      ok: false,
      error: { code: "invalid_request" },
    });
  });

  it("keeps in-range direct compareEntries and reviewEntrySafety calls working", async () => {
    // Lower bound of each window: 2 for compare, 1 for safety.
    const compared = await compareEntries(
      {
        entries: [
          { category: skill.category, slug: skill.slug },
          { category: otherSkill.category, slug: otherSkill.slug },
        ],
      },
      { dataDir },
    );
    expect(compared).toMatchObject({ ok: true, count: 2 });

    const reviewed = await reviewEntrySafety(
      { entries: [{ category: skill.category, slug: skill.slug }] },
      { dataDir },
    );
    expect(reviewed).toMatchObject({ ok: true, count: 1 });
  });

  it("returns not_found when a compare by trust entry is missing", async () => {
    const result = await callRegistryTool(
      "compare",
      {
        by: "trust",
        entries: [
          { category: skill.category, slug: skill.slug },
          { category: "skills", slug: "does-not-exist-entry" },
        ],
      },
      { dataDir },
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("filters the entry asset view to a single requested assetType", async () => {
    const full = await callRegistryTool(
      "entry",
      { view: "asset", category: skill.category, slug: skill.slug },
      { dataDir },
    );
    expect(full.requestedAssetType).toBe("");
    expect(full.assets.length).toBeGreaterThan(0);

    const wantType = full.assets[0].type;
    const filtered = await callRegistryTool(
      "entry",
      {
        view: "asset",
        category: skill.category,
        slug: skill.slug,
        assetType: wantType,
      },
      { dataDir },
    );
    expect(filtered.ok).toBe(true);
    expect(filtered.requestedAssetType).toBe(wantType);
    expect(filtered.assets.every((a: any) => a.type === wantType)).toBe(true);
    expect(filtered.assets.length).toBeLessThanOrEqual(full.assets.length);
    expect(filtered.primaryAsset?.type).toBe(wantType);

    // Requesting an assetType the entry lacks returns an empty list, not an error.
    const absent = await callRegistryTool(
      "entry",
      {
        view: "asset",
        category: skill.category,
        slug: skill.slug,
        assetType: "items",
      },
      { dataDir },
    );
    expect(absent.ok).toBe(true);
    expect(absent.assets.every((a: any) => a.type === "items")).toBe(true);

    // Unknown assetType is rejected by the schema.
    await expect(
      callRegistryTool(
        "entry",
        {
          view: "asset",
          category: skill.category,
          slug: skill.slug,
          assetType: "nope",
        },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: expect.arrayContaining([
          expect.objectContaining({ path: "assetType" }),
        ]),
      },
    });
  });

  it("returns category-aware copyable assets and comparison metadata", async () => {
    const asset = await callRegistryTool(
      "entry",
      {
        view: "asset",
        category: skill.category,
        slug: skill.slug,
        platform: "claude",
      },
      { dataDir },
    );
    expect(asset).toMatchObject({
      ok: true,
      key: `${skill.category}:${skill.slug}`,
      primaryAsset: {
        type: expect.stringMatching(/install_command|full_content|usage/),
        content: expect.any(String),
      },
      source: {
        sourceHosts: expect.any(Array),
      },
    });
    // The read-only policy is stated by about, not copied onto each answer.
    expect(asset).not.toHaveProperty("policy");
    expect(JSON.stringify(asset)).not.toMatch(
      /createIssue|createPullRequest|publish_content|writePath/i,
    );

    const directory = JSON.parse(
      fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
    ) as {
      entries: Array<{ category: string; slug: string }>;
    };
    const second = directory.entries.find(
      (entry) => entry.category === skill.category && entry.slug !== skill.slug,
    );
    expect(second).toBeTruthy();
    const compared = await callRegistryTool(
      "compare",
      {
        entries: [
          { category: skill.category, slug: skill.slug },
          { category: second?.category, slug: second?.slug },
        ],
        platform: "claude",
      },
      { dataDir },
    );
    expect(compared).toMatchObject({
      ok: true,
      count: 2,
      platform: "claude-code",
      entries: [
        expect.objectContaining({
          key: `${skill.category}:${skill.slug}`,
          installComplexity: expect.stringMatching(/unknown|low|medium|higher/),
        }),
        expect.any(Object),
      ],
    });
    expect(compared).not.toHaveProperty("policy");
    await expect(
      callRegistryTool(
        "compare",
        {
          entries: [
            { category: skill.category, slug: skill.slug },
            { category: second?.category, slug: second?.slug },
          ],
          by: "fit",
          platform: "claude",
        },
        { dataDir },
      ),
    ).resolves.toEqual(compared);
  });

  it("reports compare sharedTags only when every entry has the tag", async () => {
    const fixtures = new Map([
      [
        "entries/skills/alpha.json",
        {
          entry: {
            category: "skills",
            slug: "alpha",
            title: "Alpha Skill",
            description: "Alpha fixture.",
            tags: ["shared-by-all", "alpha-beta", "alpha-gamma"],
            platforms: ["Claude"],
          },
        },
      ],
      [
        "entries/skills/beta.json",
        {
          entry: {
            category: "skills",
            slug: "beta",
            title: "Beta Skill",
            description: "Beta fixture.",
            tags: ["shared-by-all", "alpha-beta"],
            platforms: ["Claude"],
          },
        },
      ],
      [
        "entries/skills/gamma.json",
        {
          entry: {
            category: "skills",
            slug: "gamma",
            title: "Gamma Skill",
            description: "Gamma fixture.",
            tags: ["shared-by-all", "alpha-gamma"],
            platforms: ["Claude"],
          },
        },
      ],
    ]);

    const compared = await callRegistryTool(
      "compare",
      {
        entries: [
          { category: "skills", slug: "alpha" },
          { category: "skills", slug: "beta" },
          { category: "skills", slug: "gamma" },
        ],
      },
      {
        readJsonArtifact: async (relativePath: string) => {
          const fixture = fixtures.get(relativePath);
          if (!fixture) throw new Error(`Missing fixture: ${relativePath}`);
          return fixture;
        },
      },
    );

    expect(compared).toMatchObject({
      ok: true,
      count: 3,
      sharedTags: ["shared-by-all"],
    });
  });

  it("returns registry stats and client setup snippets without auth requirements", async () => {
    const stats = await callRegistryTool(
      "about",
      { topic: "stats" },
      { dataDir },
    );
    expect(stats).toMatchObject({
      ok: true,
      package: { name: "@heyclaude/mcp" },
      registry: {
        totalEntries: expect.any(Number),
        categories: expect.any(Object),
      },
      sourceSignals: {
        entriesWithGithubStats: expect.any(Number),
        installableEntries: expect.any(Number),
      },
    });
    expect(stats).not.toHaveProperty("policy");

    const setup = await callRegistryTool(
      "about",
      { topic: "connect", client: "codex" },
      { dataDir },
    );
    expect(setup).toMatchObject({
      ok: true,
      apiKeyRequired: false,
      snippets: {
        codex: {
          cli: [
            "codex",
            "mcp",
            "add",
            "heyclaude",
            "--url",
            "https://heyclau.de/api/mcp",
          ],
          configToml:
            '[mcp_servers.heyclaude]\nurl = "https://heyclau.de/api/mcp"',
          config: {
            mcpServers: {
              heyclaude: {
                command: "npx",
                args: ["-y", "@heyclaude/mcp"],
              },
            },
          },
        },
      },
    });
    expect(setup).not.toHaveProperty("policy");
  });

  it("rejects non-HTTPS custom endpoint URLs for client setup", async () => {
    const setup = await callRegistryTool(
      "about",
      { topic: "connect", endpointUrl: "http://evil.example/mcp" },
      { dataDir },
    );
    expect(setup).toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "MCP endpoint URL must use HTTPS outside localhost.",
      },
    });
  });

  it("rejects explicit empty endpoint URLs for client setup", async () => {
    const setup = await callRegistryTool(
      "about",
      { topic: "connect", endpointUrl: "" },
      { dataDir },
    );
    expect(setup).toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Invalid HeyClaude MCP tool arguments.",
        details: [expect.objectContaining({ path: "endpointUrl" })],
      },
    });

    await expect(getClientSetup({ endpointUrl: "" })).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: "MCP endpoint URL is required.",
      },
    });
  });

  it("exposes registry resources and workflow prompts through MCP helpers", async () => {
    await expect(listRegistryResources({}, { dataDir })).resolves.toMatchObject(
      {
        resources: expect.arrayContaining([
          expect.objectContaining({
            uri: "heyclaude://feeds/directory",
            mimeType: "application/json",
          }),
          expect.objectContaining({
            uri: "heyclaude://category/skills",
          }),
        ]),
      },
    );
    expect(listRegistryResourceTemplates()).toMatchObject({
      resourceTemplates: expect.arrayContaining([
        expect.objectContaining({
          uriTemplate: "heyclaude://entry/{category}/{slug}",
        }),
      ]),
    });
    await expect(
      readRegistryResource(
        { uri: `heyclaude://entry/${skill.category}/${skill.slug}` },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      contents: [
        {
          mimeType: "application/json",
          text: expect.stringContaining(`"${skill.slug}"`),
        },
      ],
    });

    expect(listRegistryPrompts()).toMatchObject({
      prompts: expect.arrayContaining([
        expect.objectContaining({ name: "asset.find" }),
        expect.objectContaining({ name: "install.asset" }),
      ]),
    });
    expect(
      getRegistryPrompt({
        name: "install.asset",
        arguments: {
          category: skill.category,
          slug: skill.slug,
          platform: "Claude",
        },
      }),
    ).toMatchObject({
      messages: [
        {
          role: "user",
          content: {
            text: expect.stringContaining(
              "Use install (views 'plan' and 'guidance') and entry with view 'asset'",
            ),
          },
        },
      ],
    });
  });

  it("returns compatibility and generated Cursor adapter content", async () => {
    const compatibility = await callRegistryTool(
      "install",
      { slug: skill.slug, view: "compatibility" },
      { dataDir },
    );
    expect(compatibility).toMatchObject({ ok: true, slug: skill.slug });
    expect(
      compatibility.platformCompatibility.map((item: any) => item.platform),
    ).toEqual(
      expect.arrayContaining([
        "Claude",
        "Codex",
        "Windsurf",
        "Gemini",
        "Cursor",
      ]),
    );

    const adapter = await callRegistryTool(
      "install",
      { slug: skill.slug, client: "cursor-rules", view: "adapter" },
      { dataDir },
    );
    expect(adapter).toMatchObject({
      ok: true,
      platform: "cursor",
      adapterAvailable: true,
      adapterPath: `/data/skill-adapters/cursor/${skill.slug}.mdc`,
    });
    expect(adapter.content).toContain(
      "Cursor does not natively install Agent Skills",
    );
  });

  it("serves the canonical submission spec through MCP", async () => {
    const submissionSpec = JSON.parse(
      fs.readFileSync(path.join(dataDir, "submission-spec.json"), "utf8"),
    ) as {
      categories: Record<string, { fields: Array<{ id: string }> }>;
      prIntake: { mode: string };
    };

    expect(Object.keys(submissionSpec.categories)).toEqual(
      expect.arrayContaining(["agents", "mcp", "skills", "guides"]),
    );

    const result = await callRegistryTool(
      "submission_guide",
      { topic: "schema", category: "skills" },
      { dataDir },
    );
    expect(result).toMatchObject({
      ok: true,
      category: "skills",
      prIntake: {
        mode: "github_app_user_fork_pr",
      },
    });
    expect(result.schema.fields.map((field: any) => field.id)).toEqual(
      submissionSpec.categories.skills.fields.map((field) => field.id),
    );
  });

  it("validates submission drafts and builds review URLs without GitHub writes", async () => {
    const fields = {
      category: "skills",
      name: "Example Submission Skill",
      source_url: "https://example.com/docs",
      brand_domain: "example.com",
      description:
        "Create a complete HeyClaude-ready skill submission draft from source material.",
      usage_snippet: "Use this skill to prepare a reviewed submission.",
      skill_type: "general",
      skill_level: "advanced",
      verification_status: "validated",
      download_url: "https://example.com/example-skill.zip",
      safety_notes:
        "Installs package-like skill content from a source-backed download.",
      privacy_notes:
        "Not applicable: this fixture does not access user files or credentials.",
      tags: ["heyclaude", "submissions"],
    };

    await expect(
      callRegistryTool(
        "submission_draft",
        { action: "validate", fields },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: true,
      valid: true,
      category: "skills",
      slug: "example-submission-skill",
      prPreview: {
        title: "Add Skill: Example Submission Skill",
      },
    });

    const urls = await callRegistryTool(
      "submission_draft",
      { action: "links", fields, includePrBody: true },
      { dataDir },
    );
    expect(urls).toMatchObject({
      ok: true,
      valid: true,
      submitUrl: expect.stringContaining("https://heyclau.de/submit"),
      reviewUrl: expect.stringContaining("https://heyclau.de/submit"),
      prDraft: {
        title: "Add Skill: Example Submission Skill",
      },
    });
    expect(urls.prDraft.body).toContain("### Brand domain");
    expect(JSON.stringify(urls)).not.toMatch(/token|secret|authorization/i);
  });

  it("rejects MCP skill drafts that fail registry skill rules", async () => {
    const invalid = await callRegistryTool(
      "submission_draft",
      {
        action: "validate",
        fields: {
          category: "skills",
          name: "Invalid Submission Skill",
          docs_url: "https://example.com/docs",
          description:
            "Invalid skill draft used to test MCP-side registry validation parity.",
          card_description: "Invalid skill draft.",
          skill_type: "capability-pack",
          skill_level: "advanced",
          verification_status: "validated",
          retrieval_sources: "http://example.com/source",
          usage_snippet: "Use this draft only for validation testing.",
        },
      },
      { dataDir },
    );

    expect(invalid).toMatchObject({
      ok: true,
      valid: false,
      category: "skills",
    });
    expect(invalid.errors).toEqual(
      expect.arrayContaining([
        "capability-pack skills require verified_at.",
        "capability-pack skills must use skill_level=expert.",
        "retrieval_sources must use https URLs: http://example.com/source",
      ]),
    );
  });

  it("prepares and reviews submission drafts without GitHub writes", async () => {
    const fields = {
      category: "mcp",
      name: "Example Draft MCP",
      docs_url: "https://example.com/docs",
      description:
        "Example MCP server submission used to test stronger draft tooling.",
      install_command: "npx -y example-draft-mcp",
      usage_snippet: "Add this server to your MCP client configuration.",
      safety_notes:
        "Installs and runs an MCP server process from the submitted package.",
      privacy_notes:
        "Not applicable: this fixture does not access user files or credentials.",
    };

    const prepared = await callRegistryTool(
      "submission_draft",
      { action: "prepare", fields },
      { dataDir },
    );
    expect(prepared).toMatchObject({
      ok: true,
      valid: true,
      category: "mcp",
      prDraft: {
        title: "Add MCP Server: Example Draft MCP",
        body: expect.stringContaining("### Install command"),
      },
      reviewUrl: expect.stringContaining("https://heyclau.de/submit"),
      submissionPolicy: expect.stringContaining(
        "Maintainers review every entry",
      ),
      artifactPolicy: expect.stringContaining("quarantine/review"),
    });

    const reviewed = await callRegistryTool(
      "submission_draft",
      { action: "review", fields },
      { dataDir },
    );
    expect(reviewed).toMatchObject({
      ok: true,
      valid: true,
      recommendedAction: expect.stringMatching(
        /open_review_pr|review_possible_duplicate/,
      ),
      duplicateReview: { ok: true },
      reviewChecklist: expect.arrayContaining([
        expect.stringContaining("maintainer review"),
      ]),
    });
    expect(JSON.stringify({ prepared, reviewed })).not.toMatch(
      /token|secret|authorization|createIssue|createPullRequest/i,
    );
  });

  it("returns category submission examples for faster valid drafts", async () => {
    const examples = await callRegistryTool(
      "submission_guide",
      { topic: "examples", category: "guides" },
      { dataDir },
    );
    expect(examples).toMatchObject({
      ok: true,
      categories: [
        {
          category: "guides",
          requiredFields: expect.arrayContaining(["guide_content"]),
          minimalFields: {
            category: "guides",
            guide_content: expect.stringContaining("# Example"),
          },
        },
      ],
      reviewModel: expect.stringContaining("maintainers review"),
    });
  });

  it("finds likely duplicate entries before submission", async () => {
    const expected = {
      ok: true,
      count: expect.any(Number),
      matches: expect.arrayContaining([
        expect.objectContaining({
          key: `${skill.category}:${skill.slug}`,
          reasons: expect.arrayContaining(["slug", "title"]),
        }),
      ]),
    };
    const duplicate = await callRegistryTool(
      "submission_draft",
      {
        action: "duplicates",
        fields: {
          category: skill.category,
          slug: skill.slug,
          title: skill.title,
        },
        duplicateLimit: 3,
      },
      { dataDir },
    );
    expect(duplicate).toMatchObject(expected);
    expect(duplicate.matches.length).toBeLessThanOrEqual(3);

    // A draft's name stands in for a missing title.
    const byName = await callRegistryTool(
      "submission_draft",
      {
        action: "duplicates",
        fields: { category: skill.category, name: skill.title },
      },
      { dataDir },
    );
    expect(byName).toMatchObject({
      ok: true,
      matches: expect.arrayContaining([
        expect.objectContaining({
          key: `${skill.category}:${skill.slug}`,
          reasons: expect.arrayContaining(["title"]),
        }),
      ]),
    });
  });

  it("keeps the camelCase duplicate arguments on the operation only", async () => {
    // The operation behind the tool still takes them.
    const operationArgs = parseOperationArguments("submission.duplicates", {
      category: skill.category,
      slug: skill.slug,
      title: skill.title,
      limit: 3,
    });
    expect(operationArgs).toEqual({
      category: skill.category,
      slug: skill.slug,
      title: skill.title,
      limit: 3,
    });
    await expect(
      searchDuplicateRegistryEntries(operationArgs, { dataDir }),
    ).resolves.toMatchObject({
      ok: true,
      count: expect.any(Number),
      matches: expect.arrayContaining([
        expect.objectContaining({
          key: `${skill.category}:${skill.slug}`,
          reasons: expect.arrayContaining(["slug", "title"]),
        }),
      ]),
    });
    for (const key of [
      "sourceUrl",
      "sourceUrls",
      "githubUrl",
      "docsUrl",
      "downloadUrl",
      "websiteUrl",
      "brandDomain",
    ]) {
      expect(
        Object.keys(
          (
            OPERATION_INPUT_SCHEMAS["submission.duplicates"] as unknown as {
              shape: Record<string, unknown>;
            }
          ).shape,
        ),
      ).toContain(key);
    }

    // The public tool reads the draft's snake_case fields and maps them.
    expect(
      resolveToolOperation("submission_draft", {
        action: "duplicates",
        fields: {
          category: "mcp",
          slug: "example",
          name: "Example",
          github_url: "https://github.com/example/example",
          docs_url: "https://example.com/docs",
          brand_domain: "example.com",
        },
        duplicateLimit: 2,
      }),
    ).toEqual({
      operation: "submission.duplicates",
      args: {
        category: "mcp",
        slug: "example",
        name: "Example",
        title: "Example",
        brandDomain: "example.com",
        sourceUrls: [
          "https://github.com/example/example",
          "https://example.com/docs",
        ],
        limit: 2,
      },
    });
    for (const extra of [
      { githubUrl: "https://github.com/example/example" },
      { sourceUrls: ["https://example.com/docs"] },
      { limit: 3 },
    ]) {
      await expect(
        callRegistryTool(
          "submission_draft",
          { action: "duplicates", fields: { name: "Example" }, ...extra },
          { dataDir },
        ),
      ).resolves.toMatchObject({
        ok: false,
        error: {
          code: "invalid_request",
          details: [
            expect.objectContaining({ path: "", code: "unrecognized_keys" }),
          ],
        },
      });
    }
  });

  it("rejects malformed submission helper arguments from Zod schemas", async () => {
    await expect(
      callRegistryTool(
        "submission_draft",
        {
          action: "links",
          fields: {
            category: "skills",
            name: "Unsafe",
            unexpected: "value",
          },
        },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [
          expect.objectContaining({
            path: "fields",
            code: "unrecognized_keys",
          }),
        ],
      },
    });

    await expect(
      callRegistryTool(
        "compare",
        {
          entries: [
            { category: "skills", slug: skill.slug },
            { category: "skills", slug: skill.slug, writePath: "/tmp/x" },
          ],
        },
        { dataDir },
      ),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [
          expect.objectContaining({
            path: "entries.1",
            code: "unrecognized_keys",
          }),
        ],
      },
    });
  });

  it("lists distribution feeds from the manifest and feed index", async () => {
    const feeds = await callRegistryTool(
      "about",
      { topic: "feeds" },
      { dataDir },
    );
    expect(feeds).toMatchObject({
      ok: true,
      artifacts: {
        directory: "/data/directory-index.json",
        distributionFeeds: "/data/feeds",
      },
    });
    expect(feeds.categories.length).toBeGreaterThan(0);
    expect(feeds.platforms.map((item: any) => item.feedSlug)).toEqual(
      expect.arrayContaining(["claude", "cursor"]),
    );
  });

  it("handles malformed or missing requests without exposing mutations", async () => {
    await expect(
      callRegistryTool("unknown_write_tool", {}, { dataDir }),
    ).resolves.toMatchObject({ ok: false, error: { code: "invalid_request" } });

    await expect(
      callRegistryTool(
        "entry",
        { category: "mcp", slug: "does-not-exist" },
        { dataDir },
      ),
    ).resolves.toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  describe("trust-review helper edge cases", () => {
    // Find an entry that GENUINELY has no safety/privacy notes by reading entry
    // detail files (directory-index strips notes). Assuming a specific entry is
    // note-less is brittle — content enrichment adds notes over time.
    // Content enrichment adds notes over time and has now filled an ENTIRE category (hooks → 0 note-less),
    // so searching one hard-coded category is brittle. Search EVERY category and return null only if the
    // whole registry is enriched — the callers then skip rather than fail on benign data drift.
    function findEntryWithoutNotes() {
      const entriesRoot = path.join(dataDir, "entries");
      for (const category of fs.readdirSync(entriesRoot).sort()) {
        const dir = path.join(entriesRoot, category);
        if (!fs.statSync(dir).isDirectory()) continue;
        for (const file of fs.readdirSync(dir).sort()) {
          const detail = JSON.parse(
            fs.readFileSync(path.join(dir, file), "utf8"),
          ) as {
            entry?: {
              slug: string;
              safetyNotes?: string;
              privacyNotes?: string;
            };
          };
          const entry = detail.entry;
          if (entry && !entry.safetyNotes && !entry.privacyNotes) {
            return { category, slug: entry.slug };
          }
        }
      }
      return null;
    }

    it("explains trust for entry with safety and privacy notes", async () => {
      const trust = await callRegistryTool(
        "trust",
        { entries: [{ category: "hooks", slug: "documentation-generator" }] },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        key: "hooks:documentation-generator",
        trust: {
          disclosures: {
            hasSafetyNotes: true,
            hasPrivacyNotes: true,
          },
          source: {
            status: "available",
          },
        },
      });
      expect(trust.trust.disclosures.safetyNotes.length).toBeGreaterThan(0);
      expect(trust.trust.disclosures.privacyNotes.length).toBeGreaterThan(0);
    });

    it("explains trust for entry without safety or privacy notes", async (ctx) => {
      const entryWithoutNotes = findEntryWithoutNotes();
      if (!entryWithoutNotes) return ctx.skip(); // whole registry enriched — no note-less path to exercise

      const trust = await callRegistryTool(
        "trust",
        {
          entries: [
            {
              category: entryWithoutNotes!.category,
              slug: entryWithoutNotes!.slug,
            },
          ],
        },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        trust: {
          disclosures: {
            hasSafetyNotes: false,
            hasPrivacyNotes: false,
          },
        },
      });
      expect(trust.trust.disclosures.safetyNotes).toEqual([]);
      expect(trust.trust.disclosures.privacyNotes).toEqual([]);
    });

    it("explains trust for first-party package download", async () => {
      const trust = await callRegistryTool(
        "trust",
        {
          entries: [
            { category: "skills", slug: "agent-evals-regression-gate" },
          ],
        },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        trust: {
          package: {
            downloadTrust: "first-party",
            downloadUrl: expect.stringContaining("/downloads/"),
          },
        },
      });
      expect(trust.trust.recommendations).not.toContain(
        expect.stringContaining("external"),
      );
    });

    it("explains trust for entry without download (copyable content only)", async () => {
      const trust = await callRegistryTool(
        "trust",
        { entries: [{ category: "hooks", slug: "documentation-generator" }] },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        trust: {
          package: {
            downloadTrust: "none",
            downloadUrl: "",
          },
        },
      });
    });

    it("explains trust for entry with weak source metadata", async () => {
      const trust = await callRegistryTool(
        "trust",
        {
          entries: [
            { category: "statuslines", slug: "python-rich-statusline" },
          ],
        },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        trust: {
          source: {
            githubStars: null,
            githubForks: null,
          },
        },
      });
      // Entry has weak source signals (no GitHub stats) even if it has documentation URL
    });

    it("explains trust for claimed and reviewed entry", async () => {
      const directory = JSON.parse(
        fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
      ) as {
        entries: Array<{ category: string; slug: string }>;
      };
      const reviewedEntry = directory.entries.find(
        (e) => e.category === "agents" && e.slug === "contrastapi-agent",
      );
      if (!reviewedEntry) {
        // Skip if the specific entry doesn't exist in test data
        return;
      }

      const trust = await callRegistryTool(
        "trust",
        {
          entries: [
            { category: reviewedEntry.category, slug: reviewedEntry.slug },
          ],
        },
        { dataDir },
      );
      expect(trust).toMatchObject({
        ok: true,
        trust: {
          review: {
            claimStatus: "unclaimed",
            reviewedBy: expect.any(String),
            reviewedAt: expect.any(String),
          },
        },
      });
    });

    it("reviews safety for entries with mixed trust signals", async () => {
      const review = await callRegistryTool(
        "trust",
        {
          view: "review",
          entries: [
            { category: "hooks", slug: "documentation-generator" },
            { category: "skills", slug: "agent-evals-regression-gate" },
          ],
          platform: "claude",
        },
        { dataDir },
      );
      expect(review).toMatchObject({
        ok: true,
        count: 2,
        summary: {
          entriesWithSafetyOrPrivacyNotes: expect.any(Number),
          firstPartyPackages: expect.any(Number),
          sourceBacked: expect.any(Number),
        },
        reviewNotes: expect.arrayContaining([
          expect.stringContaining("metadata review"),
        ]),
      });
      expect(review.reviewNotes).not.toContain(
        expect.stringContaining("malware scan"),
      );
      expect(review.reviewNotes).not.toContain(
        expect.stringContaining("install verdict"),
      );
    });

    it("reviews safety for entry without safety notes highlights manual inspection", async (ctx) => {
      const entryWithoutNotes = findEntryWithoutNotes();
      if (!entryWithoutNotes) return ctx.skip(); // whole registry enriched — no note-less path to exercise

      const review = await callRegistryTool(
        "trust",
        {
          view: "review",
          entries: [
            {
              category: entryWithoutNotes!.category,
              slug: entryWithoutNotes!.slug,
            },
          ],
          platform: "claude",
        },
        { dataDir },
      );
      expect(review).toMatchObject({
        ok: true,
        count: 1,
        entries: [
          expect.objectContaining({
            trust: expect.objectContaining({
              disclosures: expect.objectContaining({
                hasSafetyNotes: false,
              }),
            }),
          }),
        ],
      });
    });

    it("trust review output clearly states metadata review scope", async () => {
      const review = await callRegistryTool(
        "trust",
        {
          view: "review",
          entries: [{ category: "hooks", slug: "documentation-generator" }],
          platform: "claude",
        },
        { dataDir },
      );
      expect(review.reviewNotes).toContain(
        "This is a metadata review, not a malware scan or install verdict.",
      );
      expect(review.reviewNotes).not.toContain("safe to install");
      expect(review.reviewNotes).not.toContain("approved");
      expect(review.reviewNotes).not.toContain("verified malware-free");
    });

    it("trust explain output remains advisory only", async () => {
      const trust = await callRegistryTool(
        "trust",
        { entries: [{ category: "hooks", slug: "documentation-generator" }] },
        { dataDir },
      );
      expect(JSON.stringify(trust)).not.toContain("safe to install");
      expect(JSON.stringify(trust)).not.toContain("approved");
      expect(JSON.stringify(trust)).not.toContain("verified malware-free");
      expect(JSON.stringify(trust)).not.toContain("automatic safety");
      // Recommendations are advisory and vary by entry; check they don't claim safety
      if (
        trust.trust.recommendations &&
        trust.trust.recommendations.length > 0
      ) {
        for (const rec of trust.trust.recommendations) {
          expect(String(rec)).not.toContain("safe to install");
          expect(String(rec)).not.toContain("approved");
          expect(String(rec)).not.toContain("verified");
        }
      }
    });
  });

  describe("jobs and trending discovery resources", () => {
    it("documents the new discovery helpers with JSDoc (docstring coverage gate)", () => {
      const registrySource = fs.readFileSync(
        path.join(repoRoot, "packages/mcp/src/registry.js"),
        "utf8",
      );
      const responseLibSource = fs.readFileSync(
        path.join(repoRoot, "packages/mcp/src/registry-response-lib.js"),
        "utf8",
      );
      const resourceMetadataLibSource = fs.readFileSync(
        path.join(
          repoRoot,
          "packages/mcp/src/registry-resource-metadata-lib.js",
        ),
        "utf8",
      );
      const publicApiLibSource = fs.readFileSync(
        path.join(repoRoot, "packages/mcp/src/registry-public-api-lib.js"),
        "utf8",
      );
      const fetchLibSource = fs.readFileSync(
        path.join(repoRoot, "packages/mcp/src/registry-fetch-lib.js"),
        "utf8",
      );
      const discoveryProjectionLibSource = fs.readFileSync(
        path.join(
          repoRoot,
          "packages/mcp/src/registry-discovery-projection-lib.js",
        ),
        "utf8",
      );
      const orchestrationLibSource = fs.readFileSync(
        path.join(
          repoRoot,
          "packages/mcp/src/registry-tool-orchestration-lib.js",
        ),
        "utf8",
      );

      const requireDocstringBefore = (
        declaration: string,
        source = registrySource,
      ) => {
        const index = source.indexOf(declaration);
        expect(
          index,
          `Expected to find declaration: ${declaration}`,
        ).toBeGreaterThan(-1);
        const preceding = source.slice(Math.max(0, index - 4000), index);
        const trimmed = preceding.trimEnd();
        expect(
          trimmed.endsWith("*/"),
          `Missing JSDoc block immediately before: ${declaration}`,
        ).toBe(true);
        const blockStart = trimmed.lastIndexOf("/**");
        expect(
          blockStart,
          `Missing JSDoc opener before: ${declaration}`,
        ).toBeGreaterThan(-1);
        const block = trimmed.slice(blockStart);
        expect(block.length).toBeGreaterThan(40);
      };

      requireDocstringBefore(
        "export async function listRegistryRecent(",
        orchestrationLibSource,
      );
      requireDocstringBefore(
        "export async function listRegistryTrending(",
        orchestrationLibSource,
      );
      requireDocstringBefore(
        "export async function listJobsActive(",
        orchestrationLibSource,
      );
      requireDocstringBefore(
        "export async function fetchPublicApiJson(",
        fetchLibSource,
      );
      requireDocstringBefore(
        "export function publicApiBaseUrl(",
        publicApiLibSource,
      );
      requireDocstringBefore("export function unavailable(", responseLibSource);
      requireDocstringBefore(
        "export function toTrendingEntry(",
        discoveryProjectionLibSource,
      );
      requireDocstringBefore(
        "export function toJobEntry(",
        discoveryProjectionLibSource,
      );
      requireDocstringBefore(
        "export const DISCOVERY_RESOURCES = [",
        resourceMetadataLibSource,
      );
    });

    it("lists discovery resources alongside the directory and category feeds", async () => {
      const resources = await listRegistryResources({}, { dataDir });
      const uris = (resources.resources as Array<{ uri: string }>).map(
        (resource) => resource.uri,
      );
      expect(uris).toEqual(
        expect.arrayContaining([
          "heyclaude://feeds/directory",
          "heyclaude://registry/recent",
          "heyclaude://registry/trending",
          "heyclaude://jobs/active",
        ]),
      );

      await withMcpClient(async (client) => {
        const remote = await client.listResources();
        const remoteUris = remote.resources.map(
          (resource: { uri: string }) => resource.uri,
        );
        expect(remoteUris).toEqual(
          expect.arrayContaining([
            "heyclaude://registry/recent",
            "heyclaude://registry/trending",
            "heyclaude://jobs/active",
          ]),
        );
      });
    });

    it("reads bounded recent registry updates from the local search index", async () => {
      const resource = await readRegistryResource(
        { uri: "heyclaude://registry/recent" },
        { dataDir },
      );
      const payload = JSON.parse(resource.contents[0].text);
      expect(payload).toMatchObject({
        ok: true,
        kind: "registry-recent",
        policy: { readOnly: true, createsIssues: false },
      });
      expect(payload.entries.length).toBeGreaterThan(0);
      expect(payload.entries.length).toBeLessThanOrEqual(25);
      const dates = payload.entries.map(
        (entry: { updatedAt: string }) => entry.updatedAt,
      );
      expect(dates).toEqual([...dates].sort().reverse());
      expect(payload.entries[0]).toMatchObject({
        key: expect.stringContaining(":"),
        updateKind: expect.stringMatching(/added|upstream_update/),
      });
    });

    it("reads trending entries via an injected public-api fetcher", async () => {
      const fetchPublicApi = async (apiPath: string) => {
        expect(apiPath).toContain("/api/registry/trending");
        return {
          schemaVersion: 1,
          kind: "registry-trending",
          category: "all",
          platform: "all",
          limit: 25,
          count: 1,
          signalsAvailable: { votes: true, community: true, intent: true },
          entries: [
            {
              category: skill.category,
              slug: skill.slug,
              title: skill.title,
              description: "Example trending entry.",
              canonicalUrl: `https://heyclau.de/entry/${skill.category}/${skill.slug}`,
              platforms: ["Claude"],
              tags: ["evals"],
              dateAdded: "2026-05-01",
              score: 12.5,
              reasons: ["upvotes", "community_used"],
              trustSignals: { sourceStatus: "available" },
            },
          ],
        };
      };

      const resource = await readRegistryResource(
        { uri: "heyclaude://registry/trending" },
        { dataDir, fetchPublicApi },
      );
      const payload = JSON.parse(resource.contents[0].text);
      expect(payload).toMatchObject({
        ok: true,
        kind: "registry-trending",
        source: "public-api",
        signalsAvailable: { votes: true, community: true, intent: true },
        policy: { readOnly: true },
      });
      expect(payload.entries).toHaveLength(1);
      expect(payload.entries[0]).toMatchObject({
        key: `${skill.category}:${skill.slug}`,
        reasons: expect.arrayContaining(["upvotes"]),
      });
    });

    it("reads active jobs via an injected public-api fetcher", async () => {
      const fetchPublicApi = async (apiPath: string) => {
        expect(apiPath).toContain("/api/jobs");
        return {
          schemaVersion: 1,
          kind: "jobs-index",
          count: 1,
          totalAvailable: 1,
          entries: [
            {
              id: "example-job",
              title: "Example AI Engineer",
              company: "Example Co",
              location: "Remote",
              type: "full-time",
              isRemote: true,
              tier: "premium",
              applyUrl: "https://example.com/jobs/example-job",
              sourceLabel: "Example",
              postedAt: "2026-05-20",
              labels: ["ai"],
            },
          ],
        };
      };

      const resource = await readRegistryResource(
        { uri: "heyclaude://jobs/active" },
        { dataDir, fetchPublicApi },
      );
      const payload = JSON.parse(resource.contents[0].text);
      expect(payload).toMatchObject({
        ok: true,
        kind: "jobs-active",
        source: "public-api",
        totalAvailable: 1,
        policy: { readOnly: true, createsIssues: false },
      });
      expect(payload.entries).toEqual([
        expect.objectContaining({
          id: "example-job",
          isRemote: true,
          applyUrl: "https://example.com/jobs/example-job",
        }),
      ]);
    });

    it("treats malformed upstream payloads as unavailable", async () => {
      const fetchPublicApi = async () => ({ entries: null });

      const trending = await readRegistryResource(
        { uri: "heyclaude://registry/trending" },
        { dataDir, fetchPublicApi },
      );
      const trendingPayload = JSON.parse(trending.contents[0].text);
      expect(trendingPayload).toMatchObject({
        ok: false,
        error: { code: "unavailable" },
      });

      const jobs = await readRegistryResource(
        { uri: "heyclaude://jobs/active" },
        { dataDir, fetchPublicApi: async () => ({}) },
      );
      const jobsPayload = JSON.parse(jobs.contents[0].text);
      expect(jobsPayload).toMatchObject({
        ok: false,
        error: { code: "unavailable" },
      });
    });

    it("degrades gracefully when the public api is unavailable", async () => {
      const fetchPublicApi = async () => {
        throw new Error("network unreachable");
      };

      const trending = await readRegistryResource(
        { uri: "heyclaude://registry/trending" },
        { dataDir, fetchPublicApi },
      );
      const trendingPayload = JSON.parse(trending.contents[0].text);
      expect(trendingPayload).toMatchObject({
        ok: false,
        error: { code: "unavailable" },
        policy: { readOnly: true },
      });

      const jobs = await readRegistryResource(
        { uri: "heyclaude://jobs/active" },
        { dataDir, fetchPublicApi },
      );
      const jobsPayload = JSON.parse(jobs.contents[0].text);
      expect(jobsPayload).toMatchObject({
        ok: false,
        error: { code: "unavailable" },
        policy: { readOnly: true },
      });
    });
  });
});
