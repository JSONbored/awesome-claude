import type { Entry } from "@/types/registry";

// The list is .claude-plugin/marketplace.json in this repository.
const MARKETPLACE = "JSONbored/awesome-claude";

export type PluginInstall = { id: string; label: string; command: string; note: string };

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
    command: `claude plugin install ${name} --marketplace ${MARKETPLACE}`,
    note: "Paste it in a terminal. Inside Claude Code, start it with /plugin instead of claude plugin.",
  };
  const codex = {
    id: "codex",
    label: "Codex",
    command: `codex plugin marketplace add ${MARKETPLACE} && codex plugin add ${name}@heyclaude`,
    note: "Paste it in a terminal, then start a new Codex session.",
  };
  return entry.category === "skills" ? [claude, codex] : [claude];
}
