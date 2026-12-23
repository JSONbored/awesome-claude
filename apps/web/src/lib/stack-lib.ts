/**
 * Pure helpers for stacks: a set of entries shared as one link and installed
 * with one command.
 *
 * A stack has no stored state. Its entries are the `ids` query parameter of
 * `/stack`, so a link is the whole stack and nothing is saved on the server.
 * The install command it shows is `heyclaude-mcp install` from
 * packages/mcp/src/install-lib.js; which categories each client can install
 * mirrors packages/registry/src/install-plan-lib.js and is checked against it
 * in tests/stack-lib.test.ts.
 */

import { entryRef, type EntryIdentity } from "@/lib/entry-identity";

export const STACK_LIMIT = 12;
export const STACK_NAME_LIMIT = 48;

export const STACK_CLIENTS = [
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "cursor", label: "Cursor" },
  { id: "windsurf", label: "Devin (Windsurf)" },
  { id: "gemini", label: "Gemini CLI" },
] as const;

export type StackClient = (typeof STACK_CLIENTS)[number]["id"];

/** The categories `heyclaude-mcp install` can write for each client. */
export const STACK_CLIENT_CATEGORIES: Record<StackClient, readonly string[]> = {
  "claude-code": ["agents", "commands", "rules", "mcp", "hooks", "statuslines"],
  codex: ["agents", "rules", "mcp"],
  cursor: ["rules", "mcp"],
  windsurf: ["rules"],
  gemini: ["mcp"],
};

/**
 * Categories whose install writes a script the client then runs. The install
 * command prints such a script and asks before it writes it.
 */
export const STACK_SCRIPT_CATEGORIES: readonly string[] = ["hooks", "statuslines"];

export function isStackClient(value: unknown): value is StackClient {
  return STACK_CLIENTS.some((client) => client.id === value);
}

/**
 * A stack name as shown on the page. The name comes from the link, so it is
 * reduced to letters, digits, spaces and a few separators and cut to a short
 * length: a link cannot make the page display arbitrary text or markup.
 */
export function sanitizeStackName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} '&+.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, STACK_NAME_LIMIT)
    .trim();
}

/** An entry by its name, and with the apps that it works with where these are known. */
type StackEntry = EntryIdentity & { platforms?: readonly string[] };

/** Splits a stack's entries into those the client can install and the rest. */
export function splitStackByClient<T extends StackEntry>(entries: T[], client: StackClient) {
  const isInstallable = ({ category, platforms }: T) =>
    STACK_CLIENT_CATEGORIES[client].includes(category) && (platforms?.includes(client) ?? true);
  return {
    installable: entries.filter(isInstallable),
    manual: entries.filter((entry) => !isInstallable(entry)),
  };
}

/**
 * The command that installs a stack for a client, or an empty string when the
 * client can install none of its entries. It is ready to paste: `--write` is
 * included, and the command skips any file that already differs.
 */
export function stackInstallCommand(entries: StackEntry[], client: StackClient): string {
  const { installable } = splitStackByClient(entries, client);
  if (!installable.length) return "";
  const flag = client === "claude-code" ? "" : ` --client ${client}`;
  return `npx -y @heyclaude/mcp install ${installable.map(entryRef).join(",")}${flag} --write`;
}

/** Whether a client's install command for these entries writes a script, and so asks first. */
export function stackAsksFirst(entries: StackEntry[], client: StackClient): boolean {
  return splitStackByClient(entries, client).installable.some((entry) =>
    STACK_SCRIPT_CATEGORIES.includes(entry.category),
  );
}

/** The path and query of a stack link. */
export function stackPath(entries: EntryIdentity[], name = ""): string {
  const params = new URLSearchParams();
  if (entries.length) params.set("ids", entries.slice(0, STACK_LIMIT).map(entryRef).join(","));
  const cleanName = sanitizeStackName(name);
  if (cleanName) params.set("name", cleanName);
  const query = params.toString().replaceAll("%2F", "/").replaceAll("%2C", ",");
  return query ? `/stack?${query}` : "/stack";
}

/** How many entries of each category a stack holds, largest first. */
export function stackCategoryCounts(entries: EntryIdentity[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}
