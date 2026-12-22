/**
 * Per-harness payloads for an entry, derived from its Claude Code form. The
 * MCP translation lives in mcp-harness-variants-lib.js.
 *
 * Codex loads a custom agent from `.codex/agents/<name>.toml` with `name`,
 * `description` and `developer_instructions`.
 * https://learn.chatgpt.com/docs/agent-configuration/subagents
 */

import { buildSubagentFile, getCopyText } from "./presentation-lib.js";

export {
  buildMcpHarnessVariants,
  parseMcpServers,
  setupLink,
} from "./mcp-harness-variants-lib.js";

const tomlString = (value) => JSON.stringify(value);

// A TOML multi-line string holding `text` exactly. The literal form needs no
// escaping; it cannot contain three single quotes, so fall back to the basic
// form, which escapes backslashes and double quotes.
function tomlMultiline(text) {
  if (!text.includes("'''")) return `'''\n${text}\n'''`;
  const escaped = text.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `"""\n${escaped}\n"""`;
}

/**
 * Harness variants for an agent entry. Claude Code keeps the entry's own
 * subagent file; Codex gets the same instructions as a custom agent TOML file.
 * Returns `undefined` when the entry has no prompt to carry over.
 */
export function buildAgentHarnessVariants(entry) {
  const slug = String(entry?.slug || "").trim();
  const file = buildSubagentFile(entry);
  if (!slug || !file) return undefined;
  const instructions = file.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, "").trim();
  if (!instructions) return undefined;
  const description = String(entry.cardDescription || entry.description || "")
    .replace(/\s+/g, " ")
    .trim();
  const toml = [
    `name = ${tomlString(slug.replaceAll("-", "_"))}`,
    `description = ${tomlString(description || entry.title || slug)}`,
    `developer_instructions = ${tomlMultiline(instructions)}`,
  ].join("\n");
  return {
    "claude-code": {},
    codex: {
      installCommand: "",
      configSnippet: "",
      fullCopy: toml,
      note: `Save as .codex/agents/${slug}.toml in the project, or under ~/.codex/agents/ for every project.`,
    },
  };
}

/**
 * A rule as the file each harness loads. The rule text is the same everywhere;
 * what differs is the file, its location and the frontmatter that makes the
 * harness apply it in every session.
 *
 * - Cursor: `.cursor/rules/<name>.mdc` with `description` and `alwaysApply`.
 *   A plain `.md` file there is ignored by the rules system.
 *   https://docs.grok.com/build/agents-window/rules
 * - Windsurf and Devin: `.devin/rules/<name>.md` (or `.windsurf/rules/`) with
 *   a `trigger`. https://docs.devin.ai/cli/extensibility/rules
 * - Codex: no rule files; it reads `AGENTS.md`.
 */
export function buildRuleHarnessVariants(entry) {
  const slug = String(entry?.slug || "").trim();
  const hasRule =
    String(entry?.copySnippet || "").trim() || String(entry?.body || "").trim();
  if (!slug || !hasRule) return undefined;
  const rule = String(
    getCopyText({ ...entry, category: "rules" }) || "",
  ).trim();
  // A rule that carries its own frontmatter is already written for one
  // harness; wrapping it in another's would nest two headers.
  if (!rule || rule.startsWith("---")) return undefined;
  const description = JSON.stringify(
    String(entry.cardDescription || entry.description || entry.title || slug)
      .replace(/\s+/g, " ")
      .trim(),
  );
  const file = (frontmatter) =>
    `---\n${frontmatter.join("\n")}\n---\n\n${rule}\n`;
  return {
    "claude-code": {},
    codex: {
      installCommand: "",
      configSnippet: "",
      fullCopy: rule,
      note: "Codex has no rule files. Paste this into AGENTS.md at the repository root.",
    },
    cursor: {
      installCommand: "",
      configSnippet: "",
      fullCopy: file([`description: ${description}`, "alwaysApply: true"]),
      note: `Save as .cursor/rules/${slug}.mdc. Cursor ignores a plain .md file in that folder.`,
    },
    windsurf: {
      installCommand: "",
      configSnippet: "",
      fullCopy: file([`description: ${description}`, "trigger: always_on"]),
      note: `Save as .devin/rules/${slug}.md, or .windsurf/rules/${slug}.md on older Windsurf versions.`,
    },
  };
}
