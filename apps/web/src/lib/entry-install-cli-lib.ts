/**
 * The one-command install shown on an entry page.
 *
 * `heyclaude-mcp install` (packages/mcp/src/install-lib.js) writes an entry's
 * files from the plan packages/registry/src/install-plan-lib.js builds. This
 * helper asks that same builder which clients it supports for the entry, so
 * the page offers the command only where it would do something. Pass the
 * entry detail (with its body), not a list summary: the builder reads the body.
 */

import { installPlanClients } from "@heyclaude/registry/presentation";

import { entryRef, type EntryIdentity } from "@/lib/entry-identity";
import { STACK_CLIENTS, stackPath, type StackClient } from "@/lib/stack-lib";

export type EntryInstallCli = {
  /** Clients the command supports for this entry, in display order. */
  clients: { id: StackClient; label: string }[];
  /** The command for each supported client. It prints the plan and writes nothing. */
  commands: Record<string, string>;
  /** A stack link that holds only this entry, as a starting point. */
  stackHref: string;
};

/** The install command for an entry, or null when no client can install it. */
export function entryInstallCli(
  entry: EntryIdentity & Record<string, unknown>,
): EntryInstallCli | null {
  const supported = new Set<string>(installPlanClients(entry));
  const clients = STACK_CLIENTS.filter((client) => supported.has(client.id)).map((client) => ({
    id: client.id,
    label: client.label,
  }));
  if (!clients.length) return null;
  const commands: Record<string, string> = {};
  for (const client of clients) {
    const flag = client.id === "claude-code" ? "" : ` --client ${client.id}`;
    commands[client.id] = `npx -y @heyclaude/mcp install ${entryRef(entry)}${flag} --write`;
  }
  return { clients, commands, stackHref: stackPath([entry]) };
}
