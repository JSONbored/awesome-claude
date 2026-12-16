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
describe("client-specific setup", () => {
  it("returns Codex config without a Claude command through all three tools", async () => {
    const opts = options(demo);
    const result = await getInstallGuidance(
      { ...demo, platform: "openai" },
      opts,
    );
    expect(result).toMatchObject({
      platform: "codex",
      installCommand: "",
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
    for (const r of [plan, rec]) expect(r.installPlan).toEqual([]);
    for (const row of [plan.entries[0], rec.recommendations[0]]) {
      expect(row.install.configSnippet).toBe(toml);
      expect(row.install).not.toHaveProperty("installCommand");
    }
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
  it("preserves original assets and matches CLI aliases", () => {
    expect(forInstallPlatform(demo, "")).toBe(demo);
    expect(forInstallPlatform(demo, "claude")).toMatchObject(demo);
    expect(forInstallPlatform(demo, "claude-desktop")).toMatchObject({
      installCommand: "",
      configSnippet: demo.configSnippet,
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
  it.each([
    { demo: { ...config, headers: { Example: "value" } } },
    { demo: { ...config, type: "sse" } },
    { demo: config, other: config },
    { "nested.key": config },
    { demo: { command: "local-server" } },
    { demo: { ...config, url: "http://localhost:3000" } },
  ])("does not partially translate unsupported settings %#", (mcpServers) => {
    const input = { ...demo, configSnippet: JSON.stringify({ mcpServers }) };
    expect(forInstallPlatform(input, "codex")).toMatchObject({
      configSnippet: "",
      installCommand: "",
    });
  });
});
