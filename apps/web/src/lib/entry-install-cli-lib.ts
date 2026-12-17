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
import {
  STACK_CLIENT_CATEGORIES,
  STACK_CLIENTS,
  STACK_LIMIT,
  splitStackByClient,
  stackAsksFirst,
  stackInstallCommand,
  stackPath,
  type StackClient,
} from "@/lib/stack-lib";

export type EntryInstallCli = {
  /** Clients the command supports for this entry, in display order. */
  clients: { id: StackClient; label: string }[];
  /** The command for each supported client, ready to paste. */
  commands: Record<string, string>;
  /** Clients whose command writes a script, and so asks before it installs. */
  asksFirst: Record<string, boolean>;
  /** A stack link that holds this entry, or a collection's entries. */
  stackHref: string;
  /**
   * Set for a collection: how many of its entries exist, and how many the
   * command installs for each client. The rest keep their own steps.
   */
  collection?: { total: number; installable: Record<string, number> };
};

/** The install command for an entry, or null when no client can install it. */
export function entryInstallCli(
  entry: EntryIdentity & Record<string, unknown>,
): EntryInstallCli | null {
  const supported = new Set<string>(installPlanClients(entry));
  // Offer the command only for categories the published installer handles
  // (STACK_CLIENT_CATEGORIES), so the site never shows a command an installed
  // version of the package would refuse.
  const clients = STACK_CLIENTS.filter(
    (client) =>
      supported.has(client.id) &&
      STACK_CLIENT_CATEGORIES[client.id].includes(String(entry.category)),
  ).map((client) => ({
    id: client.id,
    label: client.label,
  }));
  if (!clients.length) return null;
  const commands: Record<string, string> = {};
  const asksFirst: Record<string, boolean> = {};
  for (const client of clients) {
    const flag = client.id === "claude-code" ? "" : ` --client ${client.id}`;
    commands[client.id] = `npx -y @heyclaude/mcp install ${entryRef(entry)}${flag} --write`;
    asksFirst[client.id] = stackAsksFirst([entry], client.id);
  }
  return { clients, commands, asksFirst, stackHref: stackPath([entry]) };
}

const SAFE_PART = /^[a-z0-9][a-z0-9-]*$/;

/** A collection's entries as identities, in order, without duplicates. */
function collectionItems(entry: Record<string, unknown>): EntryIdentity[] {
  const items = Array.isArray(entry.items) ? entry.items : [];
  const seen = new Set<string>();
  const result: EntryIdentity[] = [];
  for (const item of items) {
    // The entry page holds items as "category/slug"; the registry API holds
    // them as { category, slug }.
    const [category = "", slug = "", extra] =
      typeof item === "string"
        ? item.split("/")
        : [
            String((item as { category?: unknown })?.category ?? ""),
            String((item as { slug?: unknown })?.slug ?? ""),
          ];
    if (extra !== undefined) continue;
    if (!SAFE_PART.test(category) || !SAFE_PART.test(slug)) continue;
    const key = `${category}/${slug}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ category, slug });
  }
  return result.slice(0, STACK_LIMIT);
}

/**
 * One command that installs a collection's entries, or null when the entry is
 * not a collection or none of its entries installs by command. Which entries a
 * client can install follows from their categories, as on the stack page.
 */
export function collectionInstallCli(
  entry: EntryIdentity & Record<string, unknown>,
): EntryInstallCli | null {
  if (entry.category !== "collections") return null;
  const items = collectionItems(entry);
  if (!items.length) return null;
  const commands: Record<string, string> = {};
  const installable: Record<string, number> = {};
  const asksFirst: Record<string, boolean> = {};
  for (const client of STACK_CLIENTS) {
    const command = stackInstallCommand(items, client.id);
    if (!command) continue;
    commands[client.id] = command;
    installable[client.id] = splitStackByClient(items, client.id).installable.length;
    asksFirst[client.id] = stackAsksFirst(items, client.id);
  }
  const clients = STACK_CLIENTS.filter((client) => commands[client.id]).map((client) => ({
    id: client.id,
    label: client.label,
  }));
  if (!clients.length) return null;
  return {
    clients,
    commands,
    asksFirst,
    stackHref: stackPath(items, String(entry.title ?? "")),
    collection: { total: items.length, installable },
  };
}
