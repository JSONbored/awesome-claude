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

// `npx skills add` installs a skill into whichever coding agent runs it. The
// Claude desktop app is not one of them: it takes a skill as an upload.
const SKILLS_CLI = /^npx\s+(?:(?:-y|--yes)\s+)?skills(?:@\S+)?\s+add\s/;

// Entry-level platform tags describe a resource, not every published command.
// Keep original assets available on entry.detail for manual review.
export function forInstallPlatform(entry, requested) {
  if (!String(requested ?? "").trim()) return entry;
  const platform = normalizePlatform(requested);
  const command = String(
    entry.installCommand || entry.commandSyntax || "",
  ).trim();
  const native =
    (platform !== "claude-desktop" && SKILLS_CLI.test(command)) ||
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
