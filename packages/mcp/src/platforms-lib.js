/**
 * Pure MCP platform helper functions.
 *
 * Site URL constants, platform feed slug normalization, and default skill
 * platform compatibility metadata live here.
 *
 * The public surface (`platforms.js` / `@heyclaude/mcp/platforms`) re-exports
 * everything below so existing imports stay unchanged.
 */
import { resolveMcpInstallConfig } from "./mcp-install-config-lib.js";

export const SITE_URL = "https://heyclau.de";

const MCP_TARGET_COMPATIBILITY = {
  "claude-code": {
    platform: "claude-code",
    support: "native-mcp",
    artifact: "MCP server config",
    installHint: "Add the MCP server config to Claude Code.",
  },
  codex: {
    platform: "codex",
    support: "native-mcp",
    artifact: "MCP server config",
    installHint: "Add the MCP server config to Codex.",
  },
  cursor: {
    platform: "cursor",
    support: "native-mcp",
    artifact: "MCP server config",
    installHint: "Add the MCP server config to Cursor.",
  },
  antigravity: {
    platform: "antigravity",
    support: "native-mcp",
    artifact: "MCP server config",
    installHint: "Add the MCP server config to Antigravity.",
  },
};

function slugPart(value, options = {}) {
  const text = String(value || "")
    .trim()
    .toLowerCase();
  let output = "";
  let lastWasSeparator = false;

  for (const char of text) {
    const isAlphaNumeric =
      (char >= "a" && char <= "z") || (char >= "0" && char <= "9");
    if (isAlphaNumeric) {
      output += char;
      lastWasSeparator = false;
      continue;
    }
    if (char === "&" && options.expandAmpersand) {
      if (output && !lastWasSeparator) output += "-";
      output += "and";
      lastWasSeparator = false;
      continue;
    }
    if (output && !lastWasSeparator) {
      output += "-";
      lastWasSeparator = true;
    }
  }

  return lastWasSeparator ? output.slice(0, -1) : output;
}

export function platformFeedSlug(platform) {
  return slugPart(platform, { expandAmpersand: true });
}

function buildMcpPlatformCompatibility(entry) {
  if (Array.isArray(entry.platformCompatibility)) {
    return entry.platformCompatibility;
  }
  const resolved = resolveMcpInstallConfig(entry);
  if (!resolved?.targets?.length) return [];
  return resolved.targets
    .map((target) => MCP_TARGET_COMPATIBILITY[target])
    .filter(Boolean);
}

export function buildSkillPlatformCompatibility(entry) {
  if (entry?.category === "mcp") {
    return buildMcpPlatformCompatibility(entry);
  }
  if (entry?.category !== "skills") return [];
  if (Array.isArray(entry.platformCompatibility)) {
    return entry.platformCompatibility;
  }

  const slug = String(entry?.slug || "").trim();
  return [
    {
      platform: "Claude",
      support: "native-skill",
      artifact: "SKILL.md package",
      installHint:
        "Install the skill under .claude/skills/<skill-name>/ or ~/.claude/skills/<skill-name>/.",
    },
    {
      platform: "Codex",
      support: "native-skill",
      artifact: "SKILL.md package",
      installHint:
        "Install the skill under .agents/skills/<skill-name>/ or ~/.agents/skills/<skill-name>/.",
    },
    {
      platform: "Windsurf",
      support: "native-skill",
      artifact: "SKILL.md package",
      installHint:
        "Install the skill under .devin/skills/<skill-name>/ or .agents/skills/<skill-name>/. The legacy .windsurf/skills/ folder is still read.",
    },
    {
      platform: "Gemini",
      support: "native-skill",
      artifact: "SKILL.md package",
      installHint:
        "Install the skill under .gemini/skills/<skill-name>/ or .agents/skills/<skill-name>/.",
    },
    {
      platform: "Cursor",
      support: "native-skill",
      artifact: "SKILL.md package",
      adapterUrl: `/data/skill-adapters/cursor/${slug}.mdc`,
      installHint:
        "Install the skill under .cursor/skills/<skill-name>/. A generated .cursor/rules adapter is also published for older Cursor versions.",
    },
    {
      platform: "Generic AGENTS",
      support: "manual-context",
      artifact: "SKILL.md package",
      installHint:
        "Use SKILL.md as reusable agent context or convert it into the target tool's instruction file.",
    },
  ];
}
