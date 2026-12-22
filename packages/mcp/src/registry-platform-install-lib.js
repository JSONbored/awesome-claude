import { normalizePlatform } from "./registry-normalize-lib.js";
import { resolveMcpInstallConfig } from "./mcp-install-config-lib.js";
import { buildMcpHarnessVariants } from "./mcp-harness-variants-lib.js";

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

// The entry's servers, when the snippet is a plain `mcpServers` map that
// passes the install gate and uses only settings the translator carries.
function translatableServers(entry) {
  if (typeof entry.configSnippet !== "string") return null;
  const resolved = resolveMcpInstallConfig(entry);
  if (!resolved) return null;
  const raw = JSON.parse(entry.configSnippet);
  const servers = Object.values(raw.mcpServers);
  if (
    Object.keys(raw).length !== 1 ||
    !servers.every(
      (server) =>
        server &&
        typeof server === "object" &&
        Object.keys(server).every((key) => TRANSLATED_KEYS.has(key)),
    )
  )
    return null;
  return { resolved, names: Object.keys(raw.mcpServers) };
}

// The registry's mcpServers JSON is not Codex TOML. Translate one server that
// the one-click gate accepts for Codex: a managed package runner or a public
// HTTPS endpoint, with no headers. Never drop a setting.
function codexSetup(entry) {
  const servers = translatableServers(entry);
  if (!servers?.resolved.targets.includes("codex")) return null;
  const { name, config } = servers.resolved;
  if (
    servers.names.length !== 1 ||
    servers.names[0] !== name ||
    !/^[a-zA-Z0-9_-]+$/.test(name) ||
    (config.type !== "stdio" && !config.url.startsWith("https://"))
  )
    return null;
  return buildMcpHarnessVariants(entry)?.codex ?? null;
}

// Cursor and Gemini CLI read `mcpServers` JSON with their own variable syntax
// and transport keys.
function jsonSetup(entry, platform) {
  if (!translatableServers(entry)) return null;
  return buildMcpHarnessVariants(entry)?.[platform] ?? null;
}

const SKILLS_CLI = /^npx\s+(?:(?:-y|--yes)\s+)?skills(?:@\S+)?\s+add\s/;

// What the skills CLI calls each client it installs into
// (https://github.com/vercel-labs/skills/blob/main/docs/agents.md). "universal"
// is the shared .agents/skills folder, which Claude Code does not read. A chat
// app such as Claude Desktop is not listed: it takes a skill as an upload.
const SKILLS_CLI_AGENTS = {
  "claude-code": ["claude-code"],
  codex: ["codex", "universal"],
  cursor: ["cursor", "universal"],
  gemini: ["gemini-cli", "universal"],
  windsurf: ["windsurf", "universal"],
  vscode: ["github-copilot", "universal"],
  zed: ["zed", "universal"],
  antigravity: ["antigravity", "universal"],
  continue: ["continue"],
  cli: ["universal"],
};

/** True when an `npx skills add` command installs into `platform`. */
function skillsCliInstalls(command, platform) {
  const agents = SKILLS_CLI_AGENTS[platform];
  if (!agents || !SKILLS_CLI.test(command)) return false;
  // A command that names its agents installs into those alone. Otherwise the
  // CLI asks, or uses the agent that runs it.
  const named = [
    ...command.matchAll(/\s(?:-a|--agent)((?:\s+[^\s-]\S*)+)/g),
  ].flatMap((match) => match[1].replace(/['"]/g, "").trim().split(/\s+/));
  return (
    !named.length || named.some((name) => name === "*" || agents.includes(name))
  );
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
    (platform === "claude-code" && /^(?:claude\s|\/plugin\s)/.test(command)) ||
    (platform === "codex" && /^codex\s/.test(command)) ||
    (platform === "gemini" && /^gemini\s/.test(command));
  let configSnippet = "";
  let translatedCommand = "";
  if (platform === "codex") {
    const setup = codexSetup(entry);
    configSnippet = setup?.configSnippet || "";
    translatedCommand = setup?.installCommand || "";
  } else if (platform === "gemini") {
    configSnippet = jsonSetup(entry, platform)?.configSnippet || "";
  } else if (
    platform === "claude-code" ||
    (entry.category === "mcp" &&
      ["claude-desktop", "cursor"].includes(platform))
  ) {
    configSnippet =
      (platform === "cursor" && jsonSetup(entry, platform)?.configSnippet) ||
      entry.configSnippet ||
      "";
  }
  return {
    ...entry,
    installCommand: native ? command : translatedCommand,
    commandSyntax: "",
    configSnippet,
  };
}
