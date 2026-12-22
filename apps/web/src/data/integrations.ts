import atlasRegistry from "@/generated/atlas-registry.meta.json";
import type { Integration } from "@/types/registry";
import { setupLink } from "@heyclaude/registry/presentation";
import mcpPackage from "../../../../packages/mcp/package.json";
import { PLUGIN_COMMANDS } from "@/lib/entry-plugin-lib";
import { mcpConnectSnippets } from "@/lib/mcp-connect-lib";

const REGISTRY_UPDATED_DATE = atlasRegistry.generatedAt.slice(0, 10);
export const PUBLIC_MCP_URL = "https://heyclau.de/api/mcp";
export const CLAUDE_CONNECTOR_URL = setupLink("claude-desktop", PUBLIC_MCP_URL, "HeyClaude")!;
export const CODEX_MCP_COMMAND = `codex mcp add heyclaude --url ${PUBLIC_MCP_URL}`;
export const MCP_CONNECT_SNIPPETS = mcpConnectSnippets(PUBLIC_MCP_URL);
export const CURSOR_CONNECTOR_URL = setupLink(
  "cursor",
  MCP_CONNECT_SNIPPETS.find(({ id }) => id === "cursor")!.snippet,
  "HeyClaude",
)!;
export const CURSOR_MCP_DOCS_URL = "https://docs.grok.com/build/agents-window/mcp";

export const INTEGRATIONS: Integration[] = [
  {
    slug: "web",
    name: "Web directory",
    tagline: "Browse, search and compare every entry on heyclau.de",
    kind: "web",
    tier: "Website",
    status: "live",
    mark: "heyclaude",
    bullets: [
      "Faceted search across every category",
      "Side-by-side comparison and watch lists",
      "Source-backed dossiers with copyable assets",
    ],
    primaryAction: { label: "Open browser", href: "/browse" },
    secondaryAction: { label: "Trending", href: "/trending" },
    updatedAt: REGISTRY_UPDATED_DATE,
    surface: { kind: "web", label: "Web", snippet: "https://heyclau.de" },
    trustPosture:
      "Read-only static + cached responses. No personal data persisted without consent.",
  },
  {
    slug: "plugin",
    name: "HeyClaude plugin",
    tagline:
      "Find tools for your AI agent, set them up with your approval, and check the setup you already have",
    kind: "plugin",
    tier: "Official plugin",
    status: "live",
    mark: "heyclaude",
    bullets: [
      "Suggests tools that fit your task or project, with what each one needs and can access",
      "Sets one up after you have seen what changes and said yes",
      "Checks your setup for keys in plain text, servers that cannot start and duplicates",
    ],
    primaryAction: { label: "Add it to your app", href: "#add" },
    secondaryAction: {
      label: "Source",
      href: "https://github.com/JSONbored/awesome-claude/tree/main/integrations/plugin",
    },
    install: PLUGIN_COMMANDS.map(({ id, label, command, note }) => ({
      client: id === "codex" ? "Codex and the ChatGPT desktop app" : label,
      snippet: command,
      note,
    })),
    trustPosture:
      "Nothing is written or installed before you say yes. The plugin has no hooks, so nothing runs by itself. Its connector only reads the directory and needs no account.",
  },
  {
    slug: "raycast",
    name: "Raycast extension",
    tagline: "Search HeyClaude from anywhere on macOS",
    kind: "extension",
    tier: "Official extension",
    status: "live",
    mark: "raycast",
    bullets: [
      "Search every category from a single command",
      "Copy install commands, config, and full assets without leaving Raycast",
      "Browse jobs and open reviewed submission forms",
    ],
    primaryAction: {
      label: "Install in Raycast",
      href: "https://www.raycast.com/jsonbored/heyclaude",
    },
    secondaryAction: {
      label: "Source",
      href: "https://github.com/jsonbored/awesome-claude/tree/main/integrations/raycast",
    },
    install: [{ client: "Raycast Store", snippet: "raycast://extensions/jsonbored/heyclaude" }],
    surface: {
      kind: "raycast",
      label: "Raycast",
      snippet: "raycast://extensions/jsonbored/heyclaude",
    },
    trustPosture:
      "Reads /data/raycast-index.json without storing credentials on disk. Contributors submit changes through GitHub pull requests.",
  },
  {
    slug: "mcp-server",
    name: "@heyclaude/mcp",
    tagline:
      "Search, compare and install from the directory inside Claude, Cursor, VS Code and Codex",
    kind: "mcp-server",
    tier: "First-party server",
    status: "live",
    mark: "heyclaude",
    // Our own published package — the live badge must reflect @heyclaude/mcp's
    // real version + weekly downloads, NOT the upstream MCP SDK's (which has ~39M/wk).
    npmPackage: "@heyclaude/mcp",
    githubRepo: "jsonbored/awesome-claude",
    bullets: [
      "Nine tools: find entries by task, compare them, check trust notes and get exact install steps",
      "No account or API key: connect to the remote URL and start asking",
      "Prompts and resources for workflow planning, plus a local bridge for clients without remote support",
    ],
    primaryAction: { label: "npm package", href: "https://www.npmjs.com/package/@heyclaude/mcp" },
    secondaryAction: {
      label: "Source",
      href: "https://github.com/jsonbored/awesome-claude/tree/main/packages/mcp",
    },
    version: mcpPackage.version,
    updatedAt: REGISTRY_UPDATED_DATE,
    install: MCP_CONNECT_SNIPPETS.map(({ client, snippet }) => ({ client, snippet })),
    surface: { kind: "mcp", label: "MCP", snippet: PUBLIC_MCP_URL },
    trustPosture:
      "Read-only. Server does not create issues, push to GitHub, install packages, or write local files.",
  },
  {
    slug: "public-api",
    name: "Public REST API",
    tagline: "Registry search, trending, manifest, integrity, diff",
    kind: "api",
    tier: "Public API",
    status: "live",
    mark: "openapi",
    bullets: [
      "Stable JSON shapes with artifact-contract hashes",
      "Cursored diff feed for incremental sync",
      "No auth for read endpoints; rate-limited",
    ],
    primaryAction: { label: "Open API docs", href: "/api-docs" },
    secondaryAction: { label: "Manifest", href: "https://heyclau.de/api/registry/manifest" },
    version: "v1",
    updatedAt: REGISTRY_UPDATED_DATE,
    surface: {
      kind: "api",
      label: "REST API",
      snippet: "curl https://heyclau.de/api/registry/manifest",
    },
    trustPosture:
      "Every artifact ships with a SHA-256 in the registry manifest. Use /api/registry/integrity to verify.",
  },
  {
    slug: "cursor-mdc",
    name: "Cursor .mdc adapter feed",
    tagline: "Auto-generated Cursor adapter for every Claude skill",
    kind: "adapter",
    tier: "Adapter",
    status: "live",
    mark: "cursor",
    bullets: [
      "One .mdc per skill, regenerated on every registry build",
      "Available as individual files under /data/skill-adapters/cursor/",
      "Drop straight into .cursor/rules/",
    ],
    primaryAction: { label: "Browse adapters", href: "/platforms" },
    secondaryAction: { label: "Spec", href: "/api-docs#cursor-adapter" },
    version: "schema 1",
    updatedAt: REGISTRY_UPDATED_DATE,
  },
  {
    slug: "llms-txt",
    name: "/llms.txt corpus",
    tagline: "LLM-readable index and per-entry text exports",
    kind: "feed",
    tier: "Public feed",
    status: "live",
    mark: "json",
    bullets: [
      "/llms.txt — full directory map for retrieval",
      "/llms-full.txt — entire corpus in one file",
      "/api/registry/entries/<category>/<slug>/llms — per-entry text export",
    ],
    primaryAction: { label: "View llms.txt", href: "https://heyclau.de/llms.txt" },
    secondaryAction: { label: "Full corpus", href: "https://heyclau.de/llms-full.txt" },
    updatedAt: REGISTRY_UPDATED_DATE,
  },
  {
    slug: "rss-changelog",
    name: "Registry changelog feed",
    tagline: "RSS, Atom, and JSON diff of every added / updated / removed entry",
    kind: "feed",
    tier: "Public feed",
    status: "live",
    mark: "rss",
    bullets: [
      "Per-entry artifactHash in RSS GUIDs for integrity-aware consumers",
      "Cursored diff via /api/registry/diff?hash=…",
      "Atom + RSS 2.0",
    ],
    primaryAction: { label: "RSS", href: "https://heyclau.de/feed.xml" },
    secondaryAction: { label: "Atom", href: "https://heyclau.de/atom.xml" },
    updatedAt: REGISTRY_UPDATED_DATE,
  },
  {
    slug: "ecosystem-feed",
    name: "Ecosystem feed",
    tagline: "Machine-readable export of all downstream consumers and mirrors",
    kind: "feed",
    tier: "Public feed",
    status: "live",
    mark: "json",
    bullets: [
      "JSON feed of integrations, plugins, and mirrors that consume HeyClaude",
      "Schema-versioned, SHA-256 in manifest",
    ],
    primaryAction: { label: "Open JSON", href: "https://heyclau.de/data/ecosystem-feed.json" },
    secondaryAction: { label: "Integrations index", href: "/integrations" },
    updatedAt: REGISTRY_UPDATED_DATE,
  },
  {
    slug: "github-actions",
    name: "Submission pipeline",
    tagline: "GitHub Actions for submission validation and integrity scans",
    kind: "automation",
    tier: "Automation",
    status: "live",
    mark: "github",
    bullets: [
      "Submission preflight and maintainer review",
      "Package artifact security scan",
      "Generated README and registry artifacts",
    ],
    primaryAction: {
      label: "View workflows",
      href: "https://github.com/jsonbored/awesome-claude/tree/main/.github/workflows",
    },
    secondaryAction: { label: "Submit a resource", href: "/submit" },
    updatedAt: REGISTRY_UPDATED_DATE,
  },
];

export function getIntegration(slug: string): Integration | undefined {
  return INTEGRATIONS.find((i) => i.slug === slug);
}
