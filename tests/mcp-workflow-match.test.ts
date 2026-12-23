import { describe, it, expect } from "vitest";
import { join } from "node:path";
import {
  planWorkflowToolbox,
  recommendForTask,
} from "../packages/mcp/src/registry-tool-orchestration-lib.js";
import { rankWorkflow } from "../packages/mcp/src/workflow-match.js";

const dataDir = join(process.cwd(), "apps/web/public/data");
const cases = [
  [
    "find callers of a function in a local repository",
    "codegraphcontext-mcp-server",
  ],
  ["retrieve one symbol from a tree-sitter index", "jcodemunch-mcp-server"],
  ["reproduce a browser bug against localhost", "playwright-mcp-server"],
  ["run a cloud browser on a public page", "browserbase-mcp-server"],
  ["find the owner of a Linear issue", "linear-mcp-server"],
  ["check who owns a pull request on GitHub", "github-mcp-server"],
  ["inspect Redis cache keys", "redis-mcp-server"],
  ["check DNS records in Cloudflare", "cloudflare-mcp-server"],
];
describe("task guidance", () => {
  for (const platform of ["codex", "claude-code"]) {
    it.each(cases)("matches %s on " + platform, async (task, slug) => {
      const result = await recommendForTask(
        { platform, task, category: "mcp", limit: 1 },
        { dataDir },
      );
      const pick = result.recommendations[0];
      expect(pick.slug).toBe(slug);
      expect(pick.platforms).toContain(platform);
      expect(pick.workflow.comparisonUrl).toMatch(
        /^https:\/\/heyclau\.de\/compare\//,
      );
      for (const field of ["fit", "tryFirst", "check"])
        expect(pick.workflow[field].length).toBeGreaterThan(20);
      expect(pick.safetyNotes.length).toBeGreaterThan(0);
      expect(pick.privacyNotes.length).toBeGreaterThan(0);
      expect(pick.caveats.join(" ")).not.toContain("No structured");
    });
  }
  it.each([
    ["look up current library documentation", "context7-mcp-server"],
    ["search code locally in Claude Code", "code-index-mcp-server"],
    ["look up a symbol in a tree-sitter index", "jcodemunch-mcp-server"],
    ["trace the call graph", "codegraphcontext-mcp-server"],
    ["semantic code search", "chunkhound-mcp-server"],
    ["check a browser on my machine", "playwright-mcp-server"],
    ["use a hosted browser for a test", "browserbase-mcp-server"],
  ])("explains the workflow for %s", async (goal, slug) => {
    const result = await planWorkflowToolbox(
      { goal, platform: "codex" },
      { dataDir },
    );
    const pick = result.entries[0];
    expect(pick.slug).toBe(slug);
    if (slug.startsWith("jcode"))
      expect(pick.workflow.fit).toMatch(
        /commercial use requires a paid license/i,
      );
    expect(pick.workflow.check).toBeTruthy();
    expect(pick.trust.disclosures.hasPrivacyNotes).toBe(true);
  });
  it("keeps explicit scope and declines unsupported matches", async () => {
    for (const [platform, task] of [
      ["codex", "find a tool for quuxzzyybork mcp on claude code"],
      ["codex", "run a local browser with browserbase"],
    ]) {
      const rec = await recommendForTask({ task, platform }, { dataDir });
      expect(rec.count).toBe(0);
      expect(rec.notes[0]).toContain("No matching");
    }
    // An unknown platform or category is an error naming the accepted values,
    // not a silent empty result.
    const unknownPlatform = await recommendForTask(
      { task: "inspect Redis cache keys", platform: "unknown" },
      { dataDir },
    );
    expect(unknownPlatform).toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        message: expect.stringContaining("claude-code"),
      },
    });
    const unknownCategory = await planWorkflowToolbox(
      { goal: "find callers", category: "widgets" },
      { dataDir },
    );
    expect(unknownCategory).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("Unknown category") },
    });
    // Category aliases resolve instead of failing.
    const aliased = await recommendForTask(
      { task: "postgres database access", category: "mcp-servers" },
      { dataDir },
    );
    expect(aliased.category).toBe("mcp");
    expect(aliased.count).toBeGreaterThan(0);
    // An entry that declares no platforms stays in scope for any client.
    const neutral = await recommendForTask(
      { task: "postgres database access", platform: "claude-code" },
      { dataDir },
    );
    expect(
      neutral.recommendations.map((entry: { slug: string }) => entry.slug),
    ).toContain("postgres-mcp-pro");
    const entries = [
      { category: "skills", slug: "demo", title: "Semantic code search" },
    ];
    expect(
      rankWorkflow(entries, "semantic code search", "skills")[0].entry,
    ).toBe(entries[0]);
    expect(rankWorkflow(entries, "semantic code search", "mcp")).toEqual([]);
  });
  it.each([
    ["which methods depend on this method", "codegraphcontext-mcp-server"],
    ["look up package docs for my installed version", "context7-mcp-server"],
    ["locate references to a local TypeScript symbol", "serena-mcp-server"],
    ["find the assignee of a ticket in Linear", "linear-mcp-server"],
    ["inspect an Asana task", "asana-mcp-server"],
    ["find the issue owner in Jira", "jira-mcp-server"],
    ["run an end to end test against 127.0.0.1", "playwright-mcp-server"],
  ])("recognizes %s without a category filter", async (task, slug) => {
    for (const platform of ["codex", "claude-code"]) {
      const picks = await recommendForTask(
        { platform, task, limit: 1 },
        { dataDir },
      );
      expect(picks.recommendations[0].slug).toBe(slug);
    }
  });
  it("respects client limitations and requires tracing evidence", async () => {
    const entry = {
      category: "mcp",
      slug: "gitlab-mcp-server",
      title: "GitLab MCP server",
      description: "Inspect GitLab pipelines.",
      platforms: ["claude-code"],
    };
    const readJsonArtifact = async (path: string) =>
      path.startsWith("entries/") ? { entry } : { entries: [entry] };
    for (const platform of ["codex", "claude-code"]) {
      const result = await recommendForTask(
        { platform, task: "inspect GitLab pipelines", limit: 1 },
        { readJsonArtifact },
      );
      expect(result.recommendations.map((x) => x.slug)).toEqual(
        platform === "codex" ? [] : ["gitlab-mcp-server"],
      );
    }
    const model = { category: "mcp", title: "LLM router", slug: "llm-router" };
    const trace = {
      category: "tools",
      title: "LLM tracing",
      slug: "llm-tracing",
    };
    expect(
      rankWorkflow([model, trace], "trace the steps of an llm request", "").map(
        (x) => x.entry,
      ),
    ).toEqual([trace]);
  });
  it("links guide recommendations to readable source Markdown", async () => {
    const result = await recommendForTask(
      { category: "guides", task: "choose claude extension surface", limit: 1 },
      { dataDir },
    );
    const pick = result.recommendations[0];
    expect(pick.markdownUrl).toBe(
      "https://heyclau.de/api/registry/entries/guides/choose-claude-extension-surface/llms",
    );
    expect(pick.prerequisites.length).toBeGreaterThan(0);
  });
  it("does not force unrelated tasks into code search", () => {
    for (const text of [
      "identify phone callers",
      "search code on github",
      "search a remote repository",
      "search with Claude Code",
    ]) {
      const entry = { category: "mcp", title: text, slug: "example" };
      expect(rankWorkflow([entry], text, "mcp")[0].entry).toBe(entry);
    }
    const search = rankWorkflow(
      [
        {
          category: "mcp",
          title: "Brave Search",
          slug: "brave-search-mcp-server",
        },
      ],
      "web search with brave",
      "mcp",
    );
    expect(search[0].workflow.comparisonUrl).toContain(
      "/compare/search-mcp-servers",
    );
  });
  it("does not copy install commands from a mismatched detail response", async () => {
    const entry = { category: "mcp", slug: "demo", title: "Demo service" };
    const opts = {
      readJsonArtifact: async (path: string) =>
        path === "search-index.json"
          ? { entries: [entry] }
          : { entry: { ...entry, slug: "other", installCommand: "wrong" } },
    };
    const plan = await planWorkflowToolbox({ goal: "demo" }, opts);
    expect(plan.entries[0].slug).toBe("demo");
    expect(plan.installPlan).toEqual([]);
  });
});
