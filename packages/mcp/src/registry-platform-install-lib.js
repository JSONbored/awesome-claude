import { normalizePlatform } from "./registry-normalize-lib.js";
import { resolveMcpInstallConfig } from "./mcp-install-config-lib.js";

// The registry's mcpServers JSON is not Codex TOML. Only translate a single
// plain HTTP endpoint. Never drop headers, environment, arguments or options.
function codexSnippet(entry) {
  const resolved = resolveMcpInstallConfig(entry);
  if (
    !resolved?.targets.includes("codex") ||
    typeof entry.configSnippet !== "string"
  )
    return "";
  const { name, config } = resolved;
  const raw = JSON.parse(entry.configSnippet);
  if (
    Object.keys(raw).length !== 1 ||
    Object.keys(raw.mcpServers).length !== 1 ||
    !/^[a-zA-Z0-9_-]+$/.test(name) ||
    !Object.hasOwn(raw.mcpServers, name) ||
    config.type !== "http" ||
    !config.url.startsWith("https://") ||
    Object.keys(config).some((key) => key !== "type" && key !== "url")
  )
    return "";
  return `[mcp_servers.${name}]\nurl = ${JSON.stringify(config.url)}`;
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
    (platform === "claude-code" && /^(?:claude\s|\/plugin\s)/.test(command)) ||
    (platform === "codex" && /^codex\s/.test(command)) ||
    (platform === "gemini" && /^gemini\s/.test(command));
  let configSnippet = "";
  if (platform === "codex") configSnippet = codexSnippet(entry);
  else if (
    platform === "claude-code" ||
    (entry.category === "mcp" &&
      ["claude-desktop", "cursor"].includes(platform))
  ) {
    configSnippet = entry.configSnippet || "";
  }
  return {
    ...entry,
    installCommand: native ? command : "",
    commandSyntax: "",
    configSnippet,
  };
}
