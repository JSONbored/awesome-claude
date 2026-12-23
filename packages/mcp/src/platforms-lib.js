/**
 * Pure MCP platform helper functions.
 *
 * Site URL constants, platform feed slug normalization, and default skill
 * platform compatibility metadata live here.
 *
 * The public surface (`platforms.js` / `@heyclaude/mcp/platforms`) re-exports
 * everything below so existing imports stay unchanged.
 */
import { buildMcpHarnessVariants } from "./mcp-harness-variants-lib.js";
import { resolveMcpInstallConfig } from "./mcp-install-config-lib.js";

export const SITE_URL = "https://heyclau.de";

const MCP_APP_NAMES = {
  "claude-code": "Claude Code",
  "claude-desktop": "the Claude app",
  codex: "Codex",
  cursor: "Cursor",
  vscode: "VS Code",
  windsurf: "Devin Desktop",
  gemini: "Gemini CLI",
  zed: "Zed",
  antigravity: "Antigravity",
};

// Where `heyclaude-mcp install` writes an agent or a rule for each client, as
// packages/registry/src/install-plan-lib.js has it.
const FILES = {
  agents: {
    "claude-code": (slug) => `.claude/agents/${slug}.md`,
    codex: (slug) => `.codex/agents/${slug}.toml`,
  },
  rules: {
    "claude-code": (slug) => `.claude/rules/${slug}.md`,
    codex: () => "AGENTS.md",
    cursor: (slug) => `.cursor/rules/${slug}.mdc`,
    windsurf: (slug) => `.devin/rules/${slug}.md`,
  },
};

/** The file that an agent or a rule becomes in a client, or undefined. */
export function installedFile(entry, platform) {
  const file = FILES[entry?.category]?.[platform];
  const text = String(entry?.copySnippet || entry?.body || "").trim();
  // A rule with settings of its own is only right for the app that has them.
  const isOwn = entry?.category === "rules" && /^---\s*\n/.test(text);
  return file && text && !(isOwn && platform !== "claude-code")
    ? file(entry.slug)
    : undefined;
}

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
  // The apps that the entry's page has a setup for, and those that one click installs into.
  const apps = new Set([
    ...Object.keys(buildMcpHarnessVariants(entry) ?? {}),
    ...(resolveMcpInstallConfig(entry)?.targets ?? []),
  ]);
  return [...apps].map((platform) => ({
    platform,
    support: "native-mcp",
    artifact: "MCP server config",
    installHint: `Add the MCP server config to ${MCP_APP_NAMES[platform]}.`,
  }));
}

export function buildSkillPlatformCompatibility(entry) {
  if (entry?.category === "mcp") {
    return buildMcpPlatformCompatibility(entry);
  }
  if (Object.hasOwn(FILES, entry?.category ?? "")) {
    return Object.keys(FILES[entry.category]).flatMap((platform) => {
      const file = installedFile(entry, platform);
      return file
        ? {
            platform,
            support: "native-file",
            artifact: file,
            installHint: `Install it with \`npx -y @heyclaude/mcp install ${entry.category}/${entry.slug} --client ${platform} --write\`.`,
          }
        : [];
    });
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
