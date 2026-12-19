/**
 * Pure MCP registry tool metadata helpers.
 *
 * Public policy, read-only tool name lists, and tool definition metadata live
 * here. Runtime registry handlers stay in `registry.js`.
 *
 * The public surface (`registry.js` / `@heyclaude/mcp/registry`) re-exports
 * everything below so existing imports stay unchanged.
 */
import { jsonSchemaForTool, jsonSchemaForToolOutput } from "./schemas.js";

export const MCP_PUBLIC_POLICY = {
  apiKeyRequired: false,
  readOnly: true,
  createsIssues: false,
  createsPullRequests: false,
  publishesContent: false,
  writesLocalFiles: false,
  note: "HeyClaude MCP tools only read public registry artifacts or prepare maintainer-reviewed submission drafts.",
};

export const READ_ONLY_TOOL_NAMES = [
  "registry.search",
  "registry.plan",
  "registry.recommend",
  "registry.info",
  "registry.list",
  "registry.updates",
  "entry.related",
  "entry.detail",
  "entry.asset",
  "entry.compare",
  "registry.stats",
  "install.setup",
  "install.compatibility",
  "install.guidance",
  "install.adapter",
  "install.plan",
  "registry.feeds",
  "submission.schema",
  "submission.validate",
  "submission.duplicates",
  "submission.urls",
  "submission.guidance",
  "submission.prepare",
  "submission.examples",
  "submission.review",
  "submission.policy",
  "entry.trust",
  "entry.safety",
  "entry.coverage",
];

export const LOCAL_DRAFT_TOOL_NAMES = [
  "submission.validate",
  "submission.urls",
  "submission.prepare",
  "submission.review",
];

export const TOOL_DEFINITIONS = [
  {
    name: "registry.search",
    title: "Search the HeyClaude directory",
    description:
      "Search read-only HeyClaude registry entries by query, category, exact tag, and skill platform compatibility.",
    inputSchema: jsonSchemaForTool("registry.search"),
    outputSchema: jsonSchemaForToolOutput("registry.search"),
  },
  {
    name: "registry.plan",
    title: "Plan a workflow toolkit",
    description:
      "Plan a read-only Claude or Codex workflow toolbox from ranked HeyClaude registry entries. Guided tasks include a built-in option, comparison link and result check. Review trust and permissions before using any installPlan commands.",
    inputSchema: jsonSchemaForTool("registry.plan"),
    outputSchema: jsonSchemaForToolOutput("registry.plan"),
  },
  {
    name: "registry.recommend",
    title: "Recommend resources for a task",
    description:
      "Rank HeyClaude entries for a plain-language task, optionally filtered by platform or category. Returns short cards with reasons and trust flags, a top pick and installation guidance in installPlan. For guided tasks, check workflow.tryFirst before installing, then use workflow.check to verify the result.",
    inputSchema: jsonSchemaForTool("registry.recommend"),
    outputSchema: jsonSchemaForToolOutput("registry.recommend"),
  },
  {
    name: "registry.info",
    title: "Get server and registry information",
    description:
      "Fetch read-only HeyClaude MCP package, registry, tool, and public rate-limit metadata.",
    inputSchema: jsonSchemaForTool("registry.info"),
  },
  {
    name: "registry.list",
    title: "Browse directory entries",
    description:
      "List read-only HeyClaude entries with bounded pagination and optional category, platform, tag, and query filters.",
    inputSchema: jsonSchemaForTool("registry.list"),
  },
  {
    name: "registry.updates",
    title: "List recent directory updates",
    description:
      "List recently added or upstream-updated HeyClaude entries from generated registry metadata.",
    inputSchema: jsonSchemaForTool("registry.updates"),
  },
  {
    name: "entry.related",
    title: "Find related entries",
    description:
      "Fetch read-only related HeyClaude entries based on category, tags, platforms, keywords, and source metadata.",
    inputSchema: jsonSchemaForTool("entry.related"),
  },
  {
    name: "entry.detail",
    title: "Get entry details",
    description:
      "Fetch a read-only HeyClaude registry entry detail payload by category and slug. By default (bodyMode='excerpt') the body markdown is trimmed to a short lead and large copyable fields are omitted to conserve context, with bodyChars/bodyTruncated/omittedFields describing what was dropped; pass bodyMode='full' for the complete content or 'none' to drop the body entirely. Use entry.asset to retrieve omitted install/script content.",
    inputSchema: jsonSchemaForTool("entry.detail"),
  },
  {
    name: "entry.asset",
    title: "Get an entry’s copyable content",
    description:
      "Fetch the category-aware copy/install asset for a HeyClaude entry without writing local files. Pass assetType (e.g. 'install_command', 'config_snippet') to return only that asset and avoid the full_content/script payloads when you do not need them.",
    inputSchema: jsonSchemaForTool("entry.asset"),
  },
  {
    name: "entry.compare",
    title: "Compare directory entries",
    description:
      "Compare 2-5 read-only HeyClaude entries by fit, category, platforms, source metadata, and install complexity.",
    inputSchema: jsonSchemaForTool("entry.compare"),
  },
  {
    name: "registry.stats",
    title: "Get directory statistics",
    description:
      "Fetch aggregate read-only registry stats, freshness, category counts, and real source-signal coverage.",
    inputSchema: jsonSchemaForTool("registry.stats"),
  },
  {
    name: "install.setup",
    title: "Get MCP client setup instructions",
    description:
      "Fetch read-only MCP client setup snippets for Claude Code, Codex, Claude Desktop, Cursor, Windsurf, VS Code, or remote HTTP clients.",
    inputSchema: jsonSchemaForTool("install.setup"),
  },
  {
    name: "install.compatibility",
    title: "Check skill compatibility",
    description:
      "Fetch platform compatibility metadata for a HeyClaude skill entry.",
    inputSchema: jsonSchemaForTool("install.compatibility"),
  },
  {
    name: "install.guidance",
    title: "Get installation guidance",
    description:
      "Fetch read-only install, config, usage, and package guidance for a HeyClaude entry.",
    inputSchema: jsonSchemaForTool("install.guidance"),
  },
  {
    name: "install.adapter",
    title: "Get a skill adapter",
    description:
      "Fetch generated read-only platform adapter content, currently Cursor rule adapters for skill packages.",
    inputSchema: jsonSchemaForTool("install.adapter"),
  },
  {
    name: "install.plan",
    title: "Get the exact install for an entry",
    description:
      "Return the exact files one HeyClaude entry needs for one client (Claude Code, Codex, Cursor, Windsurf or Gemini CLI): each file path and its content or config, the secrets to supply, and whether the client must be restarted. Read-only: it returns the plan and writes nothing.",
    inputSchema: jsonSchemaForTool("install.plan"),
  },
  {
    name: "registry.feeds",
    title: "List registry feeds",
    description:
      "List read-only HeyClaude registry feeds, category feeds, platform feeds, and artifact locations.",
    inputSchema: jsonSchemaForTool("registry.feeds"),
  },
  {
    name: "submission.schema",
    title: "Get submission fields",
    description:
      "Fetch read-only HeyClaude submission schemas for PR-first intake by category.",
    inputSchema: jsonSchemaForTool("submission.schema"),
  },
  {
    name: "submission.validate",
    title: "Validate a submission draft",
    description:
      "Validate the fields of a HeyClaude submission draft against the category schema without publishing it.",
    inputSchema: jsonSchemaForTool("submission.validate"),
  },
  {
    name: "submission.duplicates",
    title: "Find potential duplicate entries",
    description:
      "Search generated registry artifacts for likely duplicate entries before a user opens a submission PR.",
    inputSchema: jsonSchemaForTool("submission.duplicates"),
  },
  {
    name: "submission.urls",
    title: "Build submission preview links",
    description:
      "Build prefilled submission and review links from a validated HeyClaude draft. The links include draft fields. No content is published.",
    inputSchema: jsonSchemaForTool("submission.urls"),
  },
  {
    name: "submission.guidance",
    title: "Get category submission guidance",
    description:
      "Fetch category-specific HeyClaude contribution guidance, required fields, and review expectations.",
    inputSchema: jsonSchemaForTool("submission.guidance"),
  },
  {
    name: "submission.prepare",
    title: "Prepare a submission draft",
    description:
      "Prepare a HeyClaude submission draft with pull request text and links for maintainer review. No pull request is opened.",
    inputSchema: jsonSchemaForTool("submission.prepare"),
  },
  {
    name: "submission.examples",
    title: "Get submission examples",
    description:
      "Fetch read-only category examples and templates for faster, more accurate HeyClaude submissions.",
    inputSchema: jsonSchemaForTool("submission.examples"),
  },
  {
    name: "submission.review",
    title: "Review a submission draft",
    description:
      "Review a HeyClaude submission draft for schema errors, possible duplicates and maintainer checklist items without writing to GitHub.",
    inputSchema: jsonSchemaForTool("submission.review"),
  },
  {
    name: "submission.policy",
    title: "Get submission policies",
    description:
      "Fetch HeyClaude's read-only submission, artifact, import, and maintainer-review policy for contributors and agents.",
    inputSchema: jsonSchemaForTool("submission.policy"),
  },
  {
    name: "entry.trust",
    title: "Explain entry trust signals",
    description:
      "Explain deterministic trust, source, package, safety, privacy, and review metadata signals for one HeyClaude entry. This is a metadata review only and does not provide malware scanning, automatic safety guarantees, or installation approval.",
    inputSchema: jsonSchemaForTool("entry.trust"),
  },
  {
    name: "entry.safety",
    title: "Review safety and privacy notes",
    description:
      "Review 1-5 HeyClaude entries for source, package, safety, and privacy metadata fit before install or recommendation. This is a metadata review only and does not provide malware scanning, automatic safety guarantees, or installation approval.",
    inputSchema: jsonSchemaForTool("entry.safety"),
  },
  {
    name: "entry.coverage",
    title: "Compare trust metadata coverage",
    description:
      "Compare 2-5 HeyClaude entries side by side by how much trust metadata they disclose (source, package, safety, privacy, and review provenance) and rank them by deterministic signal coverage. This measures disclosed-metadata completeness only; it is not a malware scan, a safety verdict, or installation approval, and a higher score does not mean an entry is safe.",
    inputSchema: jsonSchemaForTool("entry.coverage"),
  },
];

for (const tool of TOOL_DEFINITIONS) {
  tool.outputSchema ||= jsonSchemaForToolOutput(tool.name);
  // Older MCP clients read the display title from annotations.
  tool.annotations = {
    title: tool.title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
}
