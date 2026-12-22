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

/** Tools that read a draft the user wrote; the remote bridge keeps them local. */
export const LOCAL_DRAFT_TOOL_NAMES = ["submission_draft"];

const tool = (name, title, description) => ({
  name,
  title,
  description,
  inputSchema: jsonSchemaForTool(name),
});

export const TOOL_DEFINITIONS = [
  tool(
    "search",
    "Search or list entries",
    "Search HeyClaude entries by keywords, or list them by category, client platform or tag. Use when the user looks for a certain MCP server, skill, plugin or other agent tool, or asks what is new. With sort 'recent' it lists newly added and updated entries. Returns short cards.",
  ),
  tool(
    "recommend",
    "Recommend entries for a task",
    "Rank HeyClaude entries for a task. Use when the user asks which MCP server, skill, plugin or other agent tool fits something they want to do. Returns short cards with reasons and trust flags, a top pick and installation guidance in installPlan. For guided tasks, workflow.tryFirst names a step that needs no install, and workflow.check says how to verify the result. Mode 'toolbox' plans a small set across categories for a multi-step goal.",
  ),
  tool(
    "entry",
    "Read one entry",
    "Fetch one entry by category and slug. Use when the user wants to know more about one tool. Returns its full detail (the body is an excerpt unless bodyMode is 'full'), its copyable install command, config or content (view 'asset'), or similar entries (view 'related').",
  ),
  tool(
    "compare",
    "Compare entries",
    "Compare 2 to 5 entries side by side. Use when the user decides between tools. Compares by fit (platforms, source, install effort) or by how much trust metadata each discloses. A metadata review, not a safety verdict.",
  ),
  tool(
    "trust",
    "Review trust metadata",
    "Explain the source, package, safety, privacy and review metadata of one entry, or review up to 5 entries before install. Use when the user asks what a tool can access or where it comes from. A metadata review only: not a malware scan, a safety guarantee or installation approval.",
  ),
  tool(
    "install",
    "Plan an install",
    "Return the exact files one entry needs for one client. Use when the user wants to set up an entry. Names each path, its content or config, the secrets to supply and whether the client must be restarted. A skill returns the command that installs it instead. Other views give install guidance, a skill's compatibility per client, or its Cursor rule adapter. Read-only: it returns the plan and writes nothing.",
  ),
  tool(
    "about",
    "About this server and registry",
    "Fetch this server's version, limits and read-only policy, registry stats and freshness, the public data feeds, or the config that connects a client to this server. Use when the user asks about HeyClaude itself or wants to connect another app to it.",
  ),
  tool(
    "submission_guide",
    "How to submit an entry",
    "Fetch contribution guidance for a category: required fields, the schema, examples and templates, and the policy on what is accepted. Use when the user wants to list a tool on HeyClaude.",
  ),
  tool(
    "submission_draft",
    "Check a submission draft",
    "Review a submission draft before a pull request: validate its fields, search for duplicates, prepare the pull request text, or build prefilled submission links. Use when the user has the facts for a listing together. Nothing is published and no pull request is opened.",
  ),
];

for (const definition of TOOL_DEFINITIONS) {
  definition.outputSchema = jsonSchemaForToolOutput(definition.name);
  // Older MCP clients read the display title from annotations.
  definition.annotations = {
    title: definition.title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
}
