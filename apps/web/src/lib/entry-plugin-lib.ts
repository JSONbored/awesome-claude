import type { Entry } from "@/types/registry";

/** What a reader adds to an app to see our plugins: .claude-plugin/marketplace.json in this repository. */
export const PLUGIN_MARKETPLACE = "JSONbored/awesome-claude";

export type PluginInstall = {
  id: string;
  label: string;
  command: string;
  note: string;
  /** Reads our plugin list again. A saved copy from before this plugin does not have it. */
  refresh: string;
};

/**
 * The commands that install one of our own entries as a plugin, one per coding
 * agent. Codex takes the skills of a plugin, so it is offered for skills only.
 */
export function pluginInstalls(entry: Pick<Entry, "category" | "pluginName">): PluginInstall[] {
  const name = entry.pluginName;
  if (!name) return [];
  const claude = {
    id: "claude-code",
    label: "Claude Code",
    command: `claude plugin install ${name} --marketplace ${PLUGIN_MARKETPLACE}`,
    note: "For a terminal, with Claude Code 2.1.292 or later. In a session, type /plugin in place of claude plugin.",
    refresh: "claude plugin marketplace update heyclaude",
  };
  const codex = {
    id: "codex",
    label: "Codex",
    command: `codex plugin marketplace add ${PLUGIN_MARKETPLACE} && codex plugin add ${name}@heyclaude`,
    note: "For a terminal. Start a new Codex session afterwards.",
    refresh: "codex plugin marketplace upgrade heyclaude",
  };
  return entry.category === "skills" ? [claude, codex] : [claude];
}

/** The commands that install our own plugin, for Claude Code and for Codex. */
export const PLUGIN_COMMANDS = pluginInstalls({ category: "skills", pluginName: "heyclaude" });
