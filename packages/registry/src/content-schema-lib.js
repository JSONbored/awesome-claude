/**
 * Pure content schema helpers.
 *
 * Heading extraction, structured field inference, SEO derivation, and category-
 * specific validation live here. Nothing in this module touches the network —
 * given the same frontmatter and body text the output is deterministic.
 *
 * The public surface (`content-schema.js` / `@heyclaude/registry/content-schema`)
 * re-exports everything below so existing imports stay unchanged.
 */
import categorySpec from "./category-spec.json" with { type: "json" };
import {
  isGitHubLogin,
  isPublicHttpUrl,
  isPublicHttpsUrl,
} from "./source-url-lib.js";
import {
  BRAND_ASSET_SOURCES,
  isAllowedBrandAssetUrl,
  normalizeBrandDomain,
} from "./brand-assets.js";
import { buildMcpHarnessVariants } from "./mcp-harness-variants-lib.js";
import { normalizePlatform } from "./platforms-lib.js";
import { skillPageInstallCommand } from "./presentation-lib.js";

const DEFAULT_DIRECTORY_REPO_URL =
  "https://github.com/JSONbored/awesome-claude";

export const CATEGORY_SCHEMAS = Object.fromEntries(
  Object.entries(categorySpec.categories).map(([category, spec]) => [
    category,
    {
      required: spec.contentRequired,
      recommended: spec.contentRecommended,
    },
  ]),
);

export const FORBIDDEN_CONTENT_FIELDS = [
  "viewCount",
  "copyCount",
  "popularityScore",
];
export const SKILL_TYPE_VALUES = categorySpec.skillTypeValues;
export const SKILL_LEVEL_VALUES = categorySpec.skillLevelValues;
export const VERIFICATION_STATUS_VALUES = categorySpec.verificationStatusValues;
export const CLAIM_STATUS_VALUES = ["unclaimed", "pending", "verified"];
const NOTE_LIST_FIELDS = new Set(["safetyNotes", "privacyNotes"]);
const MAX_NOTE_ITEMS = 8;
const MAX_NOTE_LENGTH = 320;
// A listing row shows the title on two lines at most and the author on one.
// Longer values are a keyword list, not a name; the page title for search
// engines is seoTitle.
const MAX_TITLE_LENGTH = 80;
const MAX_AUTHOR_LENGTH = 60;
export const SAFE_CONTENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function headingId(text) {
  let cleaned = "";

  for (const char of String(text || "")
    .trim()
    .toLowerCase()) {
    const isAlphaNumeric =
      (char >= "a" && char <= "z") || (char >= "0" && char <= "9");
    // Treat hyphens like any other separator so runs of adjacent separators
    // (e.g. "Setup - Installation") collapse to a single dash below instead of
    // emitting "setup---installation".
    const isSeparator =
      char === " " ||
      char === "\n" ||
      char === "\t" ||
      char === "\r" ||
      char === "-";
    if (isAlphaNumeric) cleaned += char;
    else if (isSeparator) cleaned += " ";
  }

  let output = "";
  let lastWasWhitespace = false;
  for (const char of cleaned.trim()) {
    const isWhitespace =
      char === " " || char === "\n" || char === "\t" || char === "\r";
    if (isWhitespace) {
      if (!lastWasWhitespace) output += "-";
      lastWasWhitespace = true;
      continue;
    }
    output += char;
    lastWasWhitespace = false;
  }

  return output;
}

function uniqueHeadingId(text, counts) {
  const base = headingId(text) || "section";
  const count = counts.get(base) ?? 0;
  counts.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

export function deriveCardDescription(description = "") {
  const normalized = String(description).replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  if (normalized.length <= 140) return normalized;

  const sentence = normalized.match(/^(.{0,140}[.!?])\s/);
  if (sentence?.[1]) return sentence[1];

  return `${normalized.slice(0, 137).trimEnd()}...`;
}

function compactText(value = "") {
  return String(value).replace(/\s+/g, " ").replace(/[<>]/g, "").trim();
}

function truncateForSeo(value, maxLength) {
  const normalized = compactText(value);
  if (normalized.length <= maxLength) return normalized;

  const sentence = normalized.match(
    new RegExp(`^(.{40,${maxLength}}[.!?])\\s`),
  );
  if (sentence?.[1] && sentence[1].length <= maxLength) {
    return sentence[1];
  }

  return `${normalized.slice(0, maxLength - 3).trimEnd()}...`;
}

function deriveSeoDescription(value) {
  const normalized = compactText(value);
  if (normalized.length >= 120) return truncateForSeo(normalized, 160);

  const suffix =
    "HeyClaude adds source links, install steps, compatibility, and metadata.";
  const combined = normalized ? `${normalized} ${suffix}` : suffix;
  if (combined.length <= 160) return combined;
  const sliced = combined.slice(0, 157);
  const boundary = sliced.lastIndexOf(" ");
  const safeSlice = boundary >= 120 ? sliced.slice(0, boundary) : sliced;
  return `${safeSlice.trimEnd()}...`;
}

function keywordFromValue(value) {
  // Keep +, #, and . so tech keywords (c++, c#, .net, node.js) survive intact.
  return compactText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function keywordKey(value) {
  // Keep +, #, and . so distinct tech keywords don't collapse to the same key.
  return compactText(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9+#.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function isIsoDateOrDateTime(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return true;
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(normalized) ||
    !Number.isNaN(Date.parse(normalized))
  );
}

export function deriveSeoFields(data = {}, category = "") {
  const label = categorySpec.categories[category]?.label || category;
  const title = compactText(data.title || data.name || data.slug || "Entry");
  const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];
  const explicitKeywords = Array.isArray(data.keywords)
    ? data.keywords.map(String)
    : [];
  const titleSuffix = label ? `${title} - ${label} for Claude` : title;
  const descriptionSource =
    data.seoDescription ||
    data.cardDescription ||
    data.card_description ||
    data.description ||
    "";

  const keywords = [
    ...explicitKeywords,
    ...tags,
    label,
    category,
    "claude",
    "heyclaude",
    title,
  ]
    .map(keywordFromValue)
    .filter(Boolean)
    .filter(
      (value, index, list) =>
        list.findIndex(
          (candidate) => keywordKey(candidate) === keywordKey(value),
        ) === index,
    )
    .slice(0, 12);

  return {
    seoTitle: truncateForSeo(data.seoTitle || titleSuffix, 70),
    seoDescription: deriveSeoDescription(descriptionSource),
    keywords,
  };
}

export function extractCodeBlocks(body) {
  const matches = [...body.matchAll(/```([\w-]*)\n([\s\S]*?)```/g)];
  return matches.map((match) => ({
    language: match[1] || "text",
    code: match[2].trim(),
  }));
}

export function extractHeadings(body) {
  const headings = [];
  const idCounts = new Map();
  let inCodeBlock = false;

  for (const line of String(body || "").split("\n")) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) continue;

    const trimmed = line.trimStart();
    if (!trimmed.startsWith("##")) continue;
    const markerLength = [...trimmed].findIndex((char) => char !== "#");
    if (markerLength < 2 || trimmed[markerLength] !== " ") continue;
    const headingText = trimmed.slice(markerLength + 1).trim();
    if (!headingText) continue;

    headings.push({
      depth: markerLength,
      text: headingText,
      id: uniqueHeadingId(headingText, idCounts),
    });
  }

  return headings;
}

export function stripCodeBlocks(markdown) {
  const lines = String(markdown || "").split("\n");
  const output = [];
  let inCodeBlock = false;
  let blankCount = 0;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    if (!line.trim()) {
      blankCount += 1;
      if (blankCount <= 2) output.push("");
      continue;
    }

    blankCount = 0;
    output.push(line);
  }

  return output.join("\n").trim();
}

function extractLeadParagraph(markdown) {
  const prose = stripCodeBlocks(markdown).replaceAll("\r\n", "\n").trim();

  if (!prose) return "";

  const blocks = [];
  let current = [];

  for (const line of prose.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) continue;
    if (!trimmed) {
      if (current.length) {
        blocks.push(current.join(" ").trim());
        current = [];
      }
      continue;
    }
    current.push(trimmed);
  }

  if (current.length) blocks.push(current.join(" ").trim());

  return blocks[0] || "";
}

function extractUsageCodeBlock(markdown) {
  const lines = String(markdown || "").split("\n");
  let inUsage = false;
  let inCodeBlock = false;
  const code = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inUsage) {
      inUsage = trimmed.toLowerCase() === "## usage";
      continue;
    }
    if (trimmed.startsWith("## ") && !inCodeBlock) return "";
    if (trimmed.startsWith("```")) {
      if (inCodeBlock) return code.join("\n").trim();
      inCodeBlock = true;
      continue;
    }
    if (inCodeBlock) code.push(line);
  }

  return "";
}

export function extractSections(body) {
  const lines = String(body || "").split("\n");
  const sections = [];
  const idCounts = new Map();
  let current = { title: "Overview", markdown: "" };
  let inCodeBlock = false;

  const pushCurrent = () => {
    const markdown = current.markdown.trim();
    if (!markdown) return;
    sections.push({
      title: current.title,
      id: uniqueHeadingId(current.title, idCounts),
      markdown,
    });
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      current.markdown += `${line}\n`;
      continue;
    }

    if (inCodeBlock) {
      current.markdown += `${line}\n`;
      continue;
    }

    const trimmed = line.trimStart();
    if (trimmed.startsWith("## ")) {
      pushCurrent();
      current = {
        title: trimmed.slice(3).trim(),
        markdown: "",
      };
      continue;
    }

    current.markdown += `${line}\n`;
  }

  pushCurrent();
  return sections;
}

export function inferLanguageFromCategory(category) {
  if (category === "statuslines" || category === "hooks") return "bash";
  if (category === "commands") return "text";
  return "text";
}

export function looksLikeRawScript(body) {
  if (!body) return false;
  if (body.startsWith("#!/")) return true;

  const signalCount = body.split("\n").filter((line) => {
    const trimmed = line.trim();
    return (
      trimmed.startsWith("#!/") ||
      trimmed.startsWith("echo ") ||
      trimmed.startsWith("export ") ||
      trimmed.startsWith("read -r ") ||
      trimmed.startsWith("if [") ||
      trimmed.startsWith("fi") ||
      trimmed.includes("jq -r") ||
      trimmed.includes("\\033[") ||
      trimmed.includes("statusline+=") ||
      trimmed.includes("2>/dev/null")
    );
  }).length;

  return signalCount >= 4;
}

export function normalizeBody(body, category) {
  const trimmed = String(body || "").trim();

  if (!trimmed || trimmed === "*(No content)*" || trimmed === "(No content)") {
    return "";
  }

  if (!trimmed.includes("```") && looksLikeRawScript(trimmed)) {
    return `\`\`\`${inferLanguageFromCategory(category)}\n${trimmed}\n\`\`\``;
  }

  return trimmed;
}

export function inferRepoUrl(data = {}) {
  if (
    data.repoUrl &&
    String(data.repoUrl).trim() !== DEFAULT_DIRECTORY_REPO_URL
  ) {
    return String(data.repoUrl);
  }

  return "";
}

export function inferSectionBooleans(body = "") {
  const normalized = String(body || "");

  return {
    hasPrerequisites:
      /^##\s+Prerequisites\b|^##\s+Prerequisites\s+&|^##\s+Prerequisites\s+and\b/im.test(
        normalized,
      ),
    hasTroubleshooting:
      /^##\s+Troubleshooting\b|^##\s+Troubleshooting\s+Guide\b|^##\s+Troubleshooting\s+Common\b/im.test(
        normalized,
      ),
  };
}

// Lifecycle events a hook entry may name. Claude Code and Codex read the same
// settings shape, so the list is the union of both published references:
// https://code.claude.com/docs/en/hooks and https://learn.chatgpt.com/docs/hooks
export const HOOK_EVENTS = Object.freeze([
  "SessionStart",
  "Setup",
  "UserPromptSubmit",
  "UserPromptExpansion",
  "PreSkillShellCommand",
  "PreToolUse",
  "PermissionRequest",
  "PermissionDenied",
  "PostToolUse",
  "PostToolUseFailure",
  "PostToolBatch",
  "Notification",
  "MessageDisplay",
  "SubagentStart",
  "SubagentStop",
  "TaskCreated",
  "TaskCompleted",
  "Stop",
  "StopFailure",
  "Interrupt",
  "TeammateIdle",
  "InstructionsLoaded",
  "ConfigChange",
  "CwdChanged",
  "DirectoryAdded",
  "FileChanged",
  "WorktreeCreate",
  "WorktreeRemove",
  "PreCompact",
  "PostCompact",
  "PreModelSwitch",
  "PostModelSwitch",
  "PreModelRequest",
  "PostModelRequest",
  "Elicitation",
  "ElicitationResult",
  "SessionEnd",
]);
export const HOOK_HANDLER_TYPES = Object.freeze([
  "command",
  "http",
  "mcp_tool",
  "prompt",
  "agent",
]);
const HOOK_EVENT_PATTERN = new RegExp(
  `(?<![A-Za-z])(?:${HOOK_EVENTS.join("|")})(?![A-Za-z])`,
);

/** The first hook event named as a whole word in the text. */
export function inferHookTrigger(text = "") {
  return HOOK_EVENT_PATTERN.exec(String(text))?.[0] || "";
}

// Events whose stdin carries no tool call, per the Claude Code and Codex hook
// references. A script that reads `tool_name` there gets null.
const HOOK_EVENTS_WITHOUT_TOOL_INPUT = new Set([
  "Notification",
  "PostCompact",
  "PreCompact",
  "SessionEnd",
  "SessionStart",
  "Stop",
  "SubagentStop",
  "UserPromptSubmit",
]);

/** Tool fields a hook script reads on an event that does not send them. */
export function hookToolFieldsWithoutToolEvent(trigger, script) {
  if (!HOOK_EVENTS_WITHOUT_TOOL_INPUT.has(String(trigger ?? "").trim()))
    return [];
  return [
    ...new Set(
      String(script ?? "").match(/\.tool_(?:name|input|response)\b/g) ?? [],
    ),
  ];
}

/**
 * Problems in a hook settings snippet. A snippet that is not JSON, or has no
 * `hooks` object, is some other kind of config and is left alone.
 */
export function hookSettingsErrors(snippet) {
  let settings;
  try {
    settings = JSON.parse(String(snippet ?? ""));
  } catch {
    return [];
  }
  const hooks = settings?.hooks;
  if (!hooks || typeof hooks !== "object" || Array.isArray(hooks)) return [];
  const errors = [];
  for (const [event, groups] of Object.entries(hooks)) {
    if (!HOOK_EVENTS.includes(event)) {
      errors.push(`names an unknown hook event: ${event}`);
      continue;
    }
    if (!Array.isArray(groups) || !groups.length) {
      errors.push(`${event} must be a list of matcher groups`);
      continue;
    }
    for (const group of groups) {
      const handlers = group?.hooks;
      if (!Array.isArray(handlers) || !handlers.length) {
        errors.push(`${event} groups need a hooks list of handlers`);
        break;
      }
      if (group.matcher !== undefined && typeof group.matcher !== "string") {
        errors.push(`${event} matcher must be a string`);
        break;
      }
      const invalid = handlers.find(
        (handler) => !HOOK_HANDLER_TYPES.includes(handler?.type),
      );
      if (invalid) {
        errors.push(
          `${event} handlers need a type of ${HOOK_HANDLER_TYPES.join(", ")}`,
        );
        break;
      }
    }
  }
  return errors;
}

const MCP_ADDRESS_TYPES = ["http", "streamable-http", "sse", "ws"];

/**
 * What keeps Claude Code from using a server of a JSON config. In a project or
 * in its own settings it reads only `mcpServers`, takes an entry with no `type`
 * for a program, and skips one that has a `url` then:
 * https://code.claude.com/docs/en/mcp
 * JSON about something else, such as the `servers` of VS Code or the result of
 * a tool, has no errors.
 */
export function mcpConfigErrors(snippet) {
  // A line such as "// .mcp.json" on top only names the file.
  const text = String(snippet ?? "")
    .replace(/^(?:\s*\/\/[^\n]*\n)+/, "")
    .trim();
  let config;
  try {
    config = JSON.parse(text);
  } catch (error) {
    return /^(?:\{[\s\S]*\bmcpServers\b|"mcpServers"\s*:)/.test(text)
      ? [`is not valid JSON (${error.message})`]
      : [];
  }
  const isRecord = (value) =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const isServer = (value) =>
    isRecord(value) &&
    (typeof value.url === "string" || typeof value.command === "string") &&
    (!value.type || [...MCP_ADDRESS_TYPES, "stdio"].includes(value.type));
  if (!isRecord(config)) return [];
  if (config.mcpServers === undefined) {
    const names = Object.keys(config);
    return names.every((name) => isServer(config[name]))
      ? names.map((name) => `server "${name}" needs "mcpServers" around it`)
      : [];
  }
  if (!isRecord(config.mcpServers)) return [];
  return Object.entries(config.mcpServers).flatMap(([name, server]) => {
    if (typeof server?.url !== "string" || server.command) return [];
    if (!server.type)
      return [
        `server "${name}" has a url but no type; add "type": "http" or "sse"${server.transport ? ' instead of "transport"' : ""}`,
      ];
    return MCP_ADDRESS_TYPES.includes(server.type)
      ? []
      : [`server "${name}" has a url, so its type is "http" or "sse"`];
  });
}

const OTHER_APPS =
  /\b(?:antigravity|cline|codex|continue|copilot|cursor|gemini|goose|jetbrains|kiro|lm studio|opencode|raycast|roo|vs ?code|windsurf|zed)\b/i;

/**
 * The JSON blocks in the text of a page that are for Claude. One under a
 * heading or after a line that names only another app follows its rules.
 */
export function claudeJsonBlocks(body) {
  const blocks = [];
  let heading = "";
  let label = "";
  let open;
  for (const line of String(body ?? "").split(/\r?\n/)) {
    const [, fence, language] = /^\s*(`{3,}|~{3,})\s*(\w*)/.exec(line) ?? [];
    if (open) {
      if (fence?.startsWith(open.fence) && line.trim() === fence) {
        if (open.forClaude) blocks.push(open.lines.join("\n"));
        open = undefined;
        label = "";
      } else open.lines.push(line);
    } else if (fence) {
      const place = `${heading} ${label}`;
      const forClaude =
        /^json$/i.test(language) &&
        (/claude/i.test(place) || !OTHER_APPS.test(place));
      open = { fence, forClaude, lines: [] };
    } else if (/^#{1,6} /.test(line)) {
      heading = line;
      label = "";
    } else if (line.trim()) label = line;
  }
  return blocks;
}

// Fields older statusline scripts read from stdin that Claude Code never sent.
// The documented payload is at https://code.claude.com/docs/en/statusline
const UNSENT_STATUSLINE_FIELDS =
  /\.(?:session\.(?:startTime|totalTokens|estimatedCost|promptTokens|completionTokens)|cost\.(?:total_tokens|input_tokens|output_tokens|cache_read_input_tokens|cache_creation_input_tokens)|workspace\.path|system\.memoryUsage|mcp\.servers)\b/g;

/** Stdin paths in a statusline script that Claude Code does not provide. */
export function unsentStatuslineFields(script) {
  return [
    ...new Set(String(script ?? "").match(UNSENT_STATUSLINE_FIELDS) ?? []),
  ];
}

/**
 * `refreshInterval` values in a statusline config that look like milliseconds.
 * Claude Code reads the field in seconds, so 1000 means about 17 minutes.
 */
export function statuslineRefreshMilliseconds(snippet) {
  const values = [];
  for (const match of String(snippet ?? "").matchAll(
    /"refreshInterval"\s*:\s*(\d+)/g,
  )) {
    const value = Number(match[1]);
    if (value >= 100 && !values.includes(value)) values.push(value);
  }
  return values;
}

const FIRST_CODE_BLOCK_INSTALL_CATEGORIES = new Set([
  "mcp",
  "hooks",
  "statuslines",
]);

/**
 * Normalize a frontmatter date-like value to YYYY-MM-DD.
 * Mirrors content-builder-lib's normalizeDateAdded without importing it
 * (that module already imports inferStructuredFields from here).
 */
function normalizeIsoDateField(value) {
  if (!value) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const normalized = String(value).trim();
  const isoMatch = normalized.match(/^\d{4}-\d{2}-\d{2}/);
  return isoMatch?.[0] ?? normalized;
}

/** The slug of a skill this site packages, from its download address; else undefined. */
function packagedSkillSlug(category, data) {
  if (category !== "skills") return undefined;
  const downloadUrl = String(data.downloadUrl ?? "").trim();
  return /^\/downloads\/skills\/([a-z0-9-]+)\.zip$/.exec(downloadUrl)?.[1];
}

// Steps that put no skill where an agent loads it: a package manager adding a
// library, a version check, and a clone or a download that lands outside an
// agent's skills folder, such as ~/.claude/skills. A script piped to a shell may.
const LIBRARY_INSTALL =
  /^(?:(?:python3?\s+-m\s+)?pip3?|pipx|uv(?:\s+(?:pip|tool))?|poetry|npm|pnpm|yarn(?:\s+global)?|bun|cargo|brew|gem|go|apt|apt-get)\s+(?:install|i|add|get|create|init)\b|--version$/;
const DOWNLOAD =
  /^(?:(?:git|gh\s+repo)\s+clone|curl|wget)\b(?!.*(?:\||(?:[\s/"'=]\.[\w-]+|\$\{?(?:CLAUDE_CONFIG_DIR|CODEX_HOME)(?::-[^}]*)?\}?)\/(?:[\w.-]+\/)*skills\b))/;

/** True when no step of a skill's install command installs the skill. */
function installsOnlyLibraries(command) {
  const steps = String(command ?? "")
    .replace(/\\\r?\n/g, " ")
    .split(/\n|&&|;/)
    .map((step) => step.trim().replace(/^sudo\s+/, ""))
    .filter((step) => step && !step.startsWith("#"));
  return (
    steps.length > 0 &&
    steps.every((step) => LIBRARY_INSTALL.test(step) || DOWNLOAD.test(step))
  );
}

export function inferStructuredFields(data, body, category) {
  const codeBlocks = extractCodeBlocks(body);
  const firstCodeBlock = codeBlocks[0];
  const combinedText = `${data.description ?? ""}\n${body}`;
  const leadParagraph = extractLeadParagraph(body);
  const usageCodeBlock = extractUsageCodeBlock(body);
  const commandFromTitle =
    String(data.title || "").match(/^(\/[^\s]+)/)?.[1] || "";

  const packagedSkill = packagedSkillSlug(category, data);

  const installCommand = data.installCommand
    ? String(data.installCommand)
    : category === "commands" && usageCodeBlock
      ? usageCodeBlock.split("\n")[0].trim()
      : category === "commands" && commandFromTitle
        ? commandFromTitle
        : packagedSkill
          ? skillPageInstallCommand(packagedSkill)
          : FIRST_CODE_BLOCK_INSTALL_CATEGORIES.has(category) &&
              firstCodeBlock &&
              firstCodeBlock.code.split("\n").length === 1
            ? firstCodeBlock.code.trim()
            : "";

  const commandSyntax = data.commandSyntax
    ? String(data.commandSyntax)
    : category === "commands"
      ? usageCodeBlock || commandFromTitle
      : "";

  const usageSnippet = data.usageSnippet
    ? String(data.usageSnippet)
    : commandSyntax
      ? commandSyntax
      : category === "guides"
        ? leadParagraph
        : category === "agents" || category === "rules"
          ? leadParagraph
          : category === "skills" && leadParagraph
            ? leadParagraph
            : installCommand || "";

  const copySnippet =
    category === "guides" || category === "collections"
      ? ""
      : data.copySnippet
        ? String(data.copySnippet)
        : category === "agents" || category === "rules"
          ? String(body || "").trim()
          : firstCodeBlock?.code?.trim() || usageSnippet || "";

  const scriptLanguage = data.scriptLanguage
    ? String(data.scriptLanguage)
    : looksLikeRawScript(body)
      ? inferLanguageFromCategory(category)
      : "";

  const scriptBody = data.scriptBody
    ? String(data.scriptBody)
    : looksLikeRawScript(body)
      ? body
          .replace(/^```[\w-]*\n/, "")
          .replace(/\n```$/, "")
          .trim()
      : "";

  const installable =
    typeof data.installable === "boolean"
      ? data.installable
      : Boolean(
          installCommand ||
          data.downloadUrl ||
          ["mcp", "skills", "hooks", "statuslines", "commands"].includes(
            category,
          ),
        );

  const normalizedSkillType =
    category === "skills"
      ? data.skillType
        ? String(data.skillType).trim().toLowerCase()
        : String(data.slug || "").endsWith("-capability-pack")
          ? "capability-pack"
          : "general"
      : "";

  const skillType = SKILL_TYPE_VALUES.includes(normalizedSkillType)
    ? normalizedSkillType
    : "general";
  const skillLevel =
    category === "skills"
      ? data.skillLevel
        ? String(data.skillLevel).trim().toLowerCase()
        : skillType === "capability-pack"
          ? "expert"
          : "advanced"
      : "";
  const verificationStatus =
    category === "skills"
      ? data.verificationStatus
        ? String(data.verificationStatus).trim().toLowerCase()
        : skillType === "capability-pack"
          ? "validated"
          : "draft"
      : "";
  const verifiedAt =
    category === "skills"
      ? data.verifiedAt
        ? normalizeIsoDateField(data.verifiedAt)
        : data.dateAdded
          ? normalizeIsoDateField(data.dateAdded)
          : ""
      : "";
  const retrievalSources = Array.isArray(data.retrievalSources)
    ? data.retrievalSources
        .map(String)
        .map((value) => value.trim())
        .filter(Boolean)
    : category === "skills" && data.documentationUrl
      ? [String(data.documentationUrl).trim()]
      : [];
  const testedPlatforms =
    category === "skills" && Array.isArray(data.testedPlatforms)
      ? data.testedPlatforms
          .map(String)
          .map((value) => value.trim())
          .filter(Boolean)
      : [];

  return {
    cardDescription: data.cardDescription
      ? String(data.cardDescription)
      : deriveCardDescription(data.description),
    repoUrl: inferRepoUrl(data),
    usageSnippet,
    copySnippet,
    configSnippet: data.configSnippet ? String(data.configSnippet) : "",
    commandSyntax,
    installCommand,
    installable,
    scriptLanguage,
    scriptBody,
    trigger:
      category === "hooks"
        ? data.trigger
          ? String(data.trigger)
          : inferHookTrigger(combinedText)
        : data.trigger
          ? String(data.trigger)
          : "",
    skillType: category === "skills" ? skillType : "",
    skillLevel: category === "skills" ? skillLevel : "",
    verificationStatus: category === "skills" ? verificationStatus : "",
    verifiedAt,
    retrievalSources,
    testedPlatforms,
  };
}

// Catch incomplete registrations without interpreting shell code. Leave unfamiliar
// options and compound shell expressions for manual review.
function missingMcpTarget(command) {
  const first = String(command ?? "")
    .trim()
    .replace(/\\\r?\n/g, "")
    .replace(/"[^"]*"|'[^']*'/g, "quoted")
    .split(/&&|[;|\n]/, 1)[0];
  const words = first.trim().split(/\s+/);
  if (words.slice(0, 3).join(" ") !== "claude mcp add") return false;
  let hasName = false;
  for (let i = 3; i < words.length; i++) {
    const word = words[i];
    if (word === "--") return !hasName || !words[i + 1];
    if (
      [
        "--env",
        "-e",
        "--scope",
        "-s",
        "--transport",
        "-t",
        "--header",
        "-H",
      ].includes(word)
    ) {
      i++;
      continue;
    }
    if (/^--(env|scope|transport|header)=/.test(word)) continue;
    if (word.startsWith("-")) return false;
    if (hasName) return false;
    hasName = true;
  }
  return true;
}

export function validateEntry(category, data, inferred = {}) {
  const schema = CATEGORY_SCHEMAS[category];
  const merged = { ...data, ...inferred };
  const missingRequired = [];
  const missingRecommended = [];
  // Tags lead to the pages of a topic and to related entries, in every category.
  const recommendedFields = ["tags", ...(schema?.recommended ?? [])];

  if (category === "agents" && merged.copySnippet) {
    const index = recommendedFields.indexOf("usageSnippet");
    if (index >= 0) recommendedFields.splice(index, 1);
  }

  if (category === "collections") {
    const usageIndex = recommendedFields.indexOf("usageSnippet");
    if (usageIndex >= 0) recommendedFields.splice(usageIndex, 1);
  }

  if (category === "hooks" && !merged.copySnippet && !merged.scriptBody) {
    const usageIndex = recommendedFields.indexOf("usageSnippet");
    if (usageIndex >= 0) recommendedFields.splice(usageIndex, 1);
    const copyIndex = recommendedFields.indexOf("copySnippet");
    if (copyIndex >= 0) recommendedFields.splice(copyIndex, 1);
  }

  if ((category === "mcp" || category === "skills") && !merged.installable) {
    const index = recommendedFields.indexOf("installCommand");
    if (index >= 0) recommendedFields.splice(index, 1);
  }

  const enumErrors = [];
  const semanticErrors = [];
  const slug = String(merged.slug || "").trim();

  if (category === "skills" && data.installCommand) {
    const command = String(data.installCommand);
    const pageCommand = skillPageInstallCommand(slug);
    if (packagedSkillSlug(category, data)) {
      semanticErrors.push(
        "installCommand must be left out for a skill packaged here; the page derives it, and libraries the skill uses belong in prerequisites",
      );
    } else if (
      command.toLowerCase().includes("heyclau.de") &&
      (command !== pageCommand || data.downloadUrl)
    ) {
      // The build publishes what this command downloads, for this address only.
      semanticErrors.push(
        `installCommand for a skill that installs from its page must be exactly ${pageCommand}, with no downloadUrl`,
      );
    } else if (installsOnlyLibraries(command)) {
      semanticErrors.push(
        "installCommand must install the skill itself, such as npx skills add owner/repo --skill name; libraries the skill uses belong in prerequisites",
      );
    }
  }

  if (category === "mcp" && missingMcpTarget(merged.installCommand)) {
    semanticErrors.push(
      "installCommand must give claude mcp add a server name and an HTTP endpoint or executable",
    );
  }

  if (category === "hooks") {
    const trigger = String(merged.trigger || "").trim();
    if (trigger && !HOOK_EVENTS.includes(trigger)) {
      semanticErrors.push(`trigger is not a known hook event: ${trigger}`);
    }
    for (const field of ["copySnippet", "configSnippet"]) {
      for (const error of hookSettingsErrors(merged[field])) {
        semanticErrors.push(`${field} ${error}`);
      }
    }
    for (const field of hookToolFieldsWithoutToolEvent(
      trigger,
      merged.scriptBody,
    )) {
      semanticErrors.push(
        `scriptBody reads ${field}, which ${trigger} hooks do not receive; use a tool event such as PostToolUse`,
      );
    }
  }

  if (category === "mcp") {
    for (const field of ["configSnippet", "copySnippet"])
      for (const error of mcpConfigErrors(merged[field]))
        semanticErrors.push(`${field} ${error}`);
  }

  if (category === "statuslines") {
    for (const field of unsentStatuslineFields(merged.scriptBody)) {
      semanticErrors.push(
        `scriptBody reads ${field}, which Claude Code does not send to statuslines`,
      );
    }
    for (const field of ["copySnippet", "configSnippet"]) {
      for (const value of statuslineRefreshMilliseconds(merged[field])) {
        semanticErrors.push(
          `${field} sets refreshInterval to ${value}; the field is in seconds, so use ${Math.max(1, Math.round(value / 1000))}`,
        );
      }
    }
  }

  if (slug && !SAFE_CONTENT_SLUG_PATTERN.test(slug)) {
    semanticErrors.push(
      "slug must contain only lowercase letters, numbers, and single hyphens",
    );
  }

  for (const field of schema?.required ?? []) {
    if (
      merged[field] === undefined ||
      merged[field] === null ||
      String(merged[field]).trim() === ""
    ) {
      missingRequired.push(field);
    }
  }

  for (const field of recommendedFields) {
    if (
      merged[field] === undefined ||
      merged[field] === null ||
      String(merged[field]).trim() === ""
    ) {
      missingRecommended.push(field);
    }
  }

  if (category === "skills") {
    const skillType = String(merged.skillType || "")
      .trim()
      .toLowerCase();
    const skillLevel = String(merged.skillLevel || "")
      .trim()
      .toLowerCase();
    const verificationStatus = String(merged.verificationStatus || "")
      .trim()
      .toLowerCase();
    const verifiedAt = String(merged.verifiedAt || "").trim();
    const retrievalSources = Array.isArray(merged.retrievalSources)
      ? merged.retrievalSources
          .map((value) => String(value).trim())
          .filter(Boolean)
      : [];

    if (skillType && !SKILL_TYPE_VALUES.includes(skillType)) {
      enumErrors.push(`Invalid skillType: ${skillType}`);
    }
    if (skillLevel && !SKILL_LEVEL_VALUES.includes(skillLevel)) {
      enumErrors.push(`Invalid skillLevel: ${skillLevel}`);
    }
    if (
      verificationStatus &&
      !VERIFICATION_STATUS_VALUES.includes(verificationStatus)
    ) {
      enumErrors.push(`Invalid verificationStatus: ${verificationStatus}`);
    }
    if (verifiedAt && !/^\d{4}-\d{2}-\d{2}$/.test(verifiedAt)) {
      semanticErrors.push("verifiedAt must be ISO date format YYYY-MM-DD");
    }

    if (skillType === "capability-pack") {
      if (!retrievalSources.length) {
        semanticErrors.push(
          "capability-pack skills must include retrievalSources",
        );
      }
      if (!verifiedAt) {
        semanticErrors.push("capability-pack skills must include verifiedAt");
      }
      if (skillLevel && skillLevel !== "expert") {
        semanticErrors.push(
          "capability-pack skills must use skillLevel: expert",
        );
      }
    }
  }

  const brandDomain = String(merged.brandDomain || "").trim();
  const brandAssetSource = String(merged.brandAssetSource || "")
    .trim()
    .toLowerCase();
  const brandIconUrl = String(merged.brandIconUrl || "").trim();
  const brandLogoUrl = String(merged.brandLogoUrl || "").trim();
  const brandVerifiedAt = String(merged.brandVerifiedAt || "").trim();

  if (brandDomain && !normalizeBrandDomain(brandDomain)) {
    semanticErrors.push(
      "brandDomain must be a canonical domain such as asana.com",
    );
  }
  if (brandAssetSource && !BRAND_ASSET_SOURCES.includes(brandAssetSource)) {
    semanticErrors.push(
      `brandAssetSource must be one of ${BRAND_ASSET_SOURCES.join(", ")}`,
    );
  }
  if (brandIconUrl && !isAllowedBrandAssetUrl(brandIconUrl)) {
    semanticErrors.push(
      "brandIconUrl must be HTTPS and served by Brandfetch, HeyClaude, or a local asset path",
    );
  }
  if (brandLogoUrl && !isAllowedBrandAssetUrl(brandLogoUrl)) {
    semanticErrors.push(
      "brandLogoUrl must be HTTPS and served by Brandfetch, HeyClaude, or a local asset path",
    );
  }
  if (brandVerifiedAt && !/^\d{4}-\d{2}-\d{2}$/.test(brandVerifiedAt)) {
    semanticErrors.push("brandVerifiedAt must be ISO date format YYYY-MM-DD");
  }
  if (merged.brandColors !== undefined) {
    // Validate each supplied color independently. normalizeBrandColors dedups
    // and caps at 6, so comparing its length to the raw count wrongly rejected
    // valid input that merely repeated a color or listed more than six.
    const rawBrandColors = Array.isArray(merged.brandColors)
      ? merged.brandColors
      : String(merged.brandColors ?? "").split(",");
    const providedBrandColors = rawBrandColors
      .map((value) => String(value ?? "").trim())
      .filter(Boolean);
    if (providedBrandColors.some((value) => !/^#[0-9a-f]{6}$/i.test(value))) {
      semanticErrors.push("brandColors must be hex colors such as #796eff");
    }
  }

  for (const field of [
    "authorProfileUrl",
    "repoUrl",
    // skills: https-only below — matches retrievalSources auto-derived from it
    ...(category === "skills" ? [] : ["documentationUrl"]),
    "sourceUrl",
    "docsUrl",
    "packageUrl",
    "repositoryUrl",
    "websiteUrl",
  ]) {
    if (!isPublicHttpUrl(merged[field])) {
      semanticErrors.push(`${field} must use http or https`);
    }
  }

  if (category === "skills" && !isPublicHttpsUrl(merged.documentationUrl)) {
    semanticErrors.push("documentationUrl must use https");
  }

  if (Array.isArray(merged.sourceUrls)) {
    for (const sourceUrl of merged.sourceUrls) {
      if (!isPublicHttpUrl(sourceUrl)) {
        semanticErrors.push("sourceUrls must use http or https");
        break;
      }
    }
  }

  if (Array.isArray(merged.retrievalSources)) {
    for (const retrievalSource of merged.retrievalSources) {
      if (!isPublicHttpsUrl(retrievalSource)) {
        semanticErrors.push("retrievalSources must use https URLs");
        break;
      }
    }
  }

  for (const field of [
    "submittedByUrl",
    "sourceSubmissionUrl",
    "importPrUrl",
    "claimedByUrl",
  ]) {
    if (!isPublicHttpsUrl(merged[field])) {
      semanticErrors.push(`${field} must use https`);
    }
  }

  for (const field of ["submittedAt", "reviewedAt", "claimedAt"]) {
    if (!isIsoDateOrDateTime(merged[field])) {
      semanticErrors.push(`${field} must be an ISO date or datetime`);
    }
  }

  for (const field of ["sourceSubmissionNumber", "importPrNumber"]) {
    const value = merged[field];
    if (
      value !== undefined &&
      value !== null &&
      String(value).trim() !== "" &&
      (!Number.isInteger(Number(value)) || Number(value) <= 0)
    ) {
      semanticErrors.push(`${field} must be a positive integer`);
    }
  }

  if (merged.submittedBy && !isGitHubLogin(merged.submittedBy)) {
    semanticErrors.push("submittedBy must be a GitHub username");
  }

  const claimStatus = String(merged.claimStatus || "")
    .trim()
    .toLowerCase();
  if (claimStatus && !CLAIM_STATUS_VALUES.includes(claimStatus)) {
    semanticErrors.push(
      `claimStatus must be one of ${CLAIM_STATUS_VALUES.join(", ")}`,
    );
  }

  for (const field of NOTE_LIST_FIELDS) {
    const value = merged[field];
    if (value === undefined || value === null || value === "") continue;
    if (!Array.isArray(value)) {
      semanticErrors.push(`${field} must be a list of non-empty strings`);
      continue;
    }
    if (value.length > MAX_NOTE_ITEMS) {
      semanticErrors.push(
        `${field} must include ${MAX_NOTE_ITEMS} items or fewer`,
      );
    }
    for (const item of value) {
      if (typeof item !== "string") {
        semanticErrors.push(`${field} must contain only strings`);
        continue;
      }
      const text = item.trim();
      if (!text) {
        semanticErrors.push(`${field} cannot include blank items`);
      } else if (text.length > MAX_NOTE_LENGTH) {
        semanticErrors.push(
          `${field} items must be ${MAX_NOTE_LENGTH} characters or fewer`,
        );
      }
    }
  }

  const supported = merged.supportedPlatforms;
  if (supported !== undefined) {
    const names = (Array.isArray(supported) ? supported : []).map(
      normalizePlatform,
    );
    // The apps that the page has a setup for, and that an entry can leave out.
    const setups = Object.keys(
      buildMcpHarnessVariants({ configSnippet: merged.configSnippet }) ?? {},
    );
    if (category !== "mcp")
      semanticErrors.push("supportedPlatforms is for mcp entries alone");
    else if (!names.includes("claude-code"))
      semanticErrors.push(
        "supportedPlatforms must be a list of apps with Claude Code in it",
      );
    else if (!names.every((name) => setups.includes(name)))
      semanticErrors.push(
        `supportedPlatforms can only name apps that this config has a setup for: ${setups.join(", ") || "none"}`,
      );
  }

  if (String(merged.title || "").trim().length > MAX_TITLE_LENGTH) {
    semanticErrors.push(
      `title must be ${MAX_TITLE_LENGTH} characters or fewer`,
    );
  }
  if (String(merged.author || "").trim().length > MAX_AUTHOR_LENGTH) {
    semanticErrors.push(
      `author must be ${MAX_AUTHOR_LENGTH} characters or fewer`,
    );
  }

  if (category === "tools") {
    const websiteUrl = String(merged.websiteUrl || "").trim();
    const affiliateUrl = String(merged.affiliateUrl || "").trim();
    const disclosure = String(merged.disclosure || "editorial")
      .trim()
      .toLowerCase();
    const pricingModel = String(merged.pricingModel || "")
      .trim()
      .toLowerCase();

    if (websiteUrl && !isPublicHttpsUrl(websiteUrl)) {
      semanticErrors.push("websiteUrl must use https");
    }
    if (affiliateUrl && !isPublicHttpsUrl(affiliateUrl)) {
      semanticErrors.push("affiliateUrl must use https");
    }
    if (
      disclosure &&
      ![
        "editorial",
        "heyclaude_pick",
        "affiliate",
        "sponsored",
        "claimed",
      ].includes(disclosure)
    ) {
      semanticErrors.push(
        "disclosure must be editorial, heyclaude_pick, affiliate, sponsored, or claimed",
      );
    }
    if (disclosure === "affiliate" && !affiliateUrl) {
      semanticErrors.push("affiliate tool listings must include affiliateUrl");
    }
    if (
      pricingModel &&
      ![
        "free",
        "freemium",
        "paid",
        "open-source",
        "subscription",
        "usage-based",
        "contact-sales",
      ].includes(pricingModel)
    ) {
      semanticErrors.push("pricingModel is not recognized");
    }
  }

  return { missingRequired, missingRecommended, enumErrors, semanticErrors };
}

export function orderFrontmatter(data) {
  const preferredOrder = [
    "title",
    "slug",
    "category",
    "description",
    "cardDescription",
    "seoTitle",
    "seoDescription",
    "author",
    "authorProfileUrl",
    "dateAdded",
    "submittedBy",
    "submittedByUrl",
    "submittedAt",
    "sourceSubmissionNumber",
    "sourceSubmissionUrl",
    "importPrNumber",
    "importPrUrl",
    "reviewedBy",
    "reviewedAt",
    "claimStatus",
    "claimedBy",
    "claimedByUrl",
    "claimedAt",
    "brandName",
    "brandDomain",
    "brandAssetSource",
    "brandVerifiedAt",
    "brandIconUrl",
    "brandLogoUrl",
    "brandColors",
    "websiteUrl",
    "affiliateUrl",
    "repoUrl",
    "documentationUrl",
    "pricingModel",
    "disclosure",
    "applicationCategory",
    "operatingSystem",
    "downloadUrl",
    "installable",
    "installCommand",
    "usageSnippet",
    "copySnippet",
    "configSnippet",
    "scriptLanguage",
    "scriptBody",
    "trigger",
    "items",
    "installationOrder",
    "estimatedSetupTime",
    "difficulty",
    "skillType",
    "skillLevel",
    "verificationStatus",
    "verifiedAt",
    "retrievalSources",
    "testedPlatforms",
    "supportedPlatforms",
    "prerequisites",
    "safetyNotes",
    "privacyNotes",
    "tags",
    "keywords",
    "robotsIndex",
    "robotsFollow",
    "readingTime",
  ];

  const ordered = {};

  for (const key of preferredOrder) {
    if (data[key] !== undefined && data[key] !== "") {
      ordered[key] = data[key];
    }
  }

  for (const key of Object.keys(data)) {
    if (ordered[key] !== undefined) continue;
    if (data[key] === undefined || data[key] === "") continue;
    ordered[key] = data[key];
  }

  return ordered;
}

export { DEFAULT_DIRECTORY_REPO_URL };
