/**
 * Pure MCP registry normalization helpers.
 *
 * Platform alias resolution and bounded pagination/filter normalization live
 * here. Runtime registry handlers stay in `registry.js`.
 */

// Maps a slugified platform filter input to a canonical platform ID, matching
// the canonical IDs in generated artifacts (see packages/registry platforms.js).
const platformAliases = new Map([
  ["claude", "claude-code"],
  ["claude-code", "claude-code"],
  ["claude-desktop", "claude-desktop"],
  ["codex", "codex"],
  ["openai", "codex"],
  ["windsurf", "windsurf"],
  ["devin", "windsurf"],
  ["devin-desktop", "windsurf"],
  ["devin-windsurf", "windsurf"],
  ["gemini", "gemini"],
  ["cursor", "cursor"],
  ["cursor-rules", "cursor"],
  ["vscode", "vscode"],
  ["vs-code", "vscode"],
  ["raycast", "raycast"],
  ["aider", "aider"],
  ["zed", "zed"],
  ["continue", "continue"],
  ["cli", "cli"],
  ["generic-agents", "cli"],
  ["agents", "cli"],
  ["agents-context", "cli"],
  ["agents-md", "cli"],
  ["antigravity", "antigravity"],
]);

// Canonical platform IDs, in the order agents see them in error messages.
export const REGISTRY_PLATFORM_IDS = [...new Set(platformAliases.values())];

// Canonical registry categories (packages/registry category spec order).
export const REGISTRY_CATEGORIES = [
  "agents",
  "rules",
  "mcp",
  "skills",
  "plugins",
  "hooks",
  "commands",
  "statuslines",
  "collections",
  "guides",
  "tools",
];

// Singular and long-form names agents commonly guess for a category.
const categoryAliases = new Map([
  ...REGISTRY_CATEGORIES.map((category) => [category, category]),
  ["agent", "agents"],
  ["rule", "rules"],
  ["mcp-server", "mcp"],
  ["mcp-servers", "mcp"],
  ["mcps", "mcp"],
  ["skill", "skills"],
  ["plugin", "plugins"],
  ["hook", "hooks"],
  ["command", "commands"],
  ["slash-commands", "commands"],
  ["statusline", "statuslines"],
  ["status-lines", "statuslines"],
  ["collection", "collections"],
  ["guide", "guides"],
  ["tool", "tools"],
]);

/** Resolve a category filter to its canonical ID, or "" when unknown or blank. */
export function normalizeCategory(value) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  if (!normalized) return "";
  return categoryAliases.get(normalized) || "";
}

/**
 * Validate the category and platform filters shared by the search, list,
 * update and recommendation tools. An unknown value is an error that names
 * the accepted values, never a silent empty result.
 *
 * @returns {string} The error message, or "" when both filters are usable.
 */
export function scopeFilterError(args = {}) {
  const rawCategory = String(args.category ?? "").trim();
  if (rawCategory && !normalizeCategory(rawCategory)) {
    return `Unknown category "${rawCategory}". Use one of: ${REGISTRY_CATEGORIES.join(", ")}.`;
  }
  const rawPlatform = String(args.platform ?? "").trim();
  if (rawPlatform && !normalizePlatform(rawPlatform)) {
    return `Unknown platform "${rawPlatform}". Use one of: ${REGISTRY_PLATFORM_IDS.join(", ")}.`;
  }
  return "";
}

export function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export function normalizeLimit(value, fallback = 10) {
  // Present-but-empty query params (e.g. `?limit=`) coerce to Number("") === 0
  // and would otherwise clamp to 1. Treat blank strings as "absent".
  if (typeof value === "string" && value.trim() === "") return fallback;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(1, Math.min(25, Math.trunc(numeric)));
}

export function normalizeOffset(value) {
  if (typeof value === "string" && value.trim() === "") return 0;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(5000, Math.trunc(numeric)));
}

export function normalizePlatform(value) {
  const normalized = normalizeText(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!normalized) return "";
  // Unrecognized input -> "" (callers treat falsy as "no filter"), not raw leak.
  return platformAliases.get(normalized) || "";
}
