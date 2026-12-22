// Which npm and PyPI packages an MCP entry runs. Pure, so it can be tested.
import { packageOfCommand } from "../../packages/mcp/src/command-package-lib.js";

// Packages that set up a vendor's own server, which runs somewhere else. Their
// license is not the server's.
const INSTALLERS = new Set([
  "npm:@composio/mcp",
  "npm:@posthog/wizard",
  "npm:cookiy-mcp",
  "npm:create-webclaw",
  "npm:demand-discovery-install",
]);

/** Every `command` with its `args` in a JSON config, however it is nested. */
export function configCommands(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) configCommands(item, found);
  } else if (value && typeof value === "object") {
    if (typeof value.command === "string") {
      const args = Array.isArray(value.args) ? value.args.map(String) : [];
      found.push([...value.command.split(/\s+/), ...args]);
    }
    for (const item of Object.values(value)) configCommands(item, found);
  }
  return found;
}

/** The JSON in a config, also with a sentence around it. */
export function parseConfig(snippet) {
  const text = String(snippet ?? "");
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return undefined;
  }
}

/** Every command line in an entry's install command, as its words. */
export function installCommands(entry) {
  return String(entry.installCommand ?? "")
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n|&&|;|\|/)
    .map((line) =>
      line
        .trim()
        .split(/\s+/)
        .map((word) => word.replace(/^["'`]+|["'`]+$/g, "")),
    );
}

/**
 * The packages an MCP entry's own server runs from, as `registry:name`. The
 * config says what runs; the install command counts only when the config names
 * no package.
 */
export function entryPackages(entry) {
  if (entry.category !== "mcp") return [];
  const configured = configCommands(parseConfig(entry.configSnippet));
  for (const commands of [configured, installCommands(entry)]) {
    const keys = commands
      .map(packageOfCommand)
      .filter((key) => key && !INSTALLERS.has(key));
    if (keys.length) return [...new Set(keys)];
  }
  return [];
}
