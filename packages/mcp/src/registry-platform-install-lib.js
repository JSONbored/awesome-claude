import { normalizePlatform } from "./registry-normalize-lib.js";
import { resolveMcpInstallConfig } from "./mcp-install-config-lib.js";
import {
  buildMcpHarnessVariants,
  setupLink,
} from "./mcp-harness-variants-lib.js";

// The settings the translator carries into another client's format. A server
// with any other key is not translated, so no option is silently dropped.
const TRANSLATED_KEYS = new Set([
  "type",
  "url",
  "command",
  "args",
  "env",
  "headers",
]);

// Whether the snippet is a plain `mcpServers` map that uses only settings the
// translator carries.
function isTranslatable(entry) {
  let raw;
  try {
    raw = JSON.parse(entry.configSnippet);
  } catch {
    return false;
  }
  return (
    raw !== null &&
    typeof raw === "object" &&
    Object.keys(raw).length === 1 &&
    Object.values(raw.mcpServers ?? {}).every(
      (server) =>
        server &&
        typeof server === "object" &&
        Object.keys(server).every((key) => TRANSLATED_KEYS.has(key)),
    )
  );
}

// The registry's mcpServers JSON is not Codex TOML. Translate one server that
// the one-click gate accepts for Codex: a managed package runner or a public
// HTTPS endpoint, with no headers. Never drop a setting.
function codexSetup(entry) {
  const resolved = isTranslatable(entry) && resolveMcpInstallConfig(entry);
  if (!resolved || !resolved.targets.includes("codex")) return null;
  const { name, config } = resolved;
  const names = Object.keys(JSON.parse(entry.configSnippet).mcpServers);
  if (
    names.length !== 1 ||
    names[0] !== name ||
    !/^[a-zA-Z0-9_-]+$/.test(name) ||
    (config.type !== "stdio" && !config.url.startsWith("https://"))
  )
    return null;
  return buildMcpHarnessVariants(entry)?.codex ?? null;
}

// Cursor, Gemini CLI and the Claude app read `mcpServers` JSON with their own
// form of a variable and their own transport keys.
function jsonSetup(entry, platform) {
  if (!isTranslatable(entry)) return null;
  return buildMcpHarnessVariants(entry)?.[platform] ?? null;
}

const SKILLS_CLI = /^npx\s+(?:(?:-y|--yes)\s+)?skills(?:@\S+)?\s+add\s/;

// The agents the skills CLI installs into one shared folder, .agents/skills, by
// its own names (https://github.com/vercel-labs/skills/blob/main/docs/agents.md).
// A command that names one of them installs for all. Claude Code reads its own
// folder only.
const SHARED_FOLDER_AGENTS = [
  "codex",
  "cursor",
  "gemini-cli",
  "github-copilot",
  "universal",
  "windsurf",
  "zed",
];

// The agents whose install serves each client. A chat app such as Claude
// Desktop is not listed: it takes a skill as an upload.
const SKILLS_CLI_AGENTS = {
  "claude-code": ["claude-code"],
  continue: ["continue"],
  // It shares the project folder but has a folder of its own for `-g`.
  antigravity: ["antigravity", "universal"],
  cli: SHARED_FOLDER_AGENTS,
  codex: SHARED_FOLDER_AGENTS,
  cursor: SHARED_FOLDER_AGENTS,
  gemini: SHARED_FOLDER_AGENTS,
  vscode: SHARED_FOLDER_AGENTS,
  windsurf: SHARED_FOLDER_AGENTS,
  zed: SHARED_FOLDER_AGENTS,
};

/** True when an `npx skills add` command installs into `platform`. */
function skillsCliInstalls(command, platform) {
  const agents = SKILLS_CLI_AGENTS[platform];
  if (!agents || !SKILLS_CLI.test(command)) return false;
  // A command that names its agents installs into those alone. Otherwise the
  // CLI asks, or uses the agent that runs it.
  const [options] = command
    .replace(/\\\r?\n/g, " ")
    .split(/\n|;\s|\s[&|;#]/, 1);
  const named = [
    ...options.matchAll(/\s(?:-a|--agent)((?:[\s=]+[^\s=-]\S*)+)/g),
  ].flatMap((match) => match[1].match(/[\w*-]+/g));
  return (
    !named.length || named.some((name) => name === "*" || agents.includes(name))
  );
}

// Whether another installer's command puts a skill where `platform` loads it. It
// does, unless it belongs to another client, names one, or writes to its folder.
function skillInstallerServes(command, platform) {
  if (!command || SKILLS_CLI.test(command)) return false;
  const owner = /^(?:claude|\/plugin)\s|\.claude\//.test(command)
    ? "claude-code"
    : /(?:^|\s)(claude-code|codex|cursor|windsurf|gemini)(?=\s|$)/.exec(
        command,
      )?.[1];
  return owner
    ? owner === platform
    : Object.hasOwn(SKILLS_CLI_AGENTS, platform);
}

// Entry-level platform tags describe a resource, not every published command.
// Keep original assets available on entry.detail for manual review.
export function forInstallPlatform(entry, requested) {
  if (!String(requested ?? "").trim()) return entry;
  const platform = normalizePlatform(requested);
  const command = String(
    entry.installCommand || entry.commandSyntax || "",
  ).trim();
  const native =
    skillsCliInstalls(command, platform) ||
    (entry.category === "skills" && skillInstallerServes(command, platform)) ||
    (platform === "claude-code" && /^(?:claude\s|\/plugin\s)/.test(command)) ||
    (platform === "codex" && /^codex\s/.test(command)) ||
    (platform === "gemini" && /^gemini\s/.test(command));
  const setup =
    platform === "codex" ? codexSetup(entry) : jsonSetup(entry, platform);
  const link =
    setup?.configSnippet &&
    setupLink(platform, setup.configSnippet, entry.title);
  // Neither of the two replaces ${NAME}, and only one reads a web address. A
  // text with a config in it says itself what it is for.
  const original = String(entry.configSnippet ?? "");
  const readsOriginal =
    platform === "claude-code" ||
    (entry.category === "mcp" &&
      ["claude-desktop", "cursor"].includes(platform) &&
      !(
        original.startsWith("{") &&
        (original.includes("${") ||
          (platform === "claude-desktop" && /"url"\s*:/.test(original)))
      ));
  return {
    ...entry,
    installCommand: native ? command : setup?.installCommand || "",
    commandSyntax: "",
    configSnippet:
      setup?.configSnippet || (readsOriginal && entry.configSnippet) || "",
    // How the config gets into this client, and what to set first.
    ...(setup?.note ? { setupNote: setup.note } : {}),
    ...(link ? { setupLink: link } : {}),
  };
}
