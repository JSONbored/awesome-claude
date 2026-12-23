import { namesEntry, queryIdentifiers } from "@heyclaude/mcp/search-identifiers";
import { commandName, type McpConfigServerReport } from "@/lib/mcp-config-validator-lib";
import type { Entry } from "@/types/registry";

type Server = Pick<McpConfigServerReport, "command" | "args" | "url">;

/** The command or the address of a server as one line, without the keys that it held. */
export function serverLine({ command, args, url }: Server) {
  return url || [command, ...args].filter(Boolean).join(" ");
}

/**
 * The directory's entry of a server that a config names by its package, image or address.
 * An entry of exactly this one comes before one that has another address of the same server.
 */
export function listingOf(server: Server, servers: readonly Entry[]): Entry | undefined {
  const line = server.url || [commandName(server.command ?? ""), ...server.args].join(" ");
  const asked = queryIdentifiers(line);
  let near: Entry | undefined;
  for (const entry of servers) {
    const fit = namesEntry(asked, entry);
    if (fit === 2) return entry;
    if (fit) near ??= entry;
  }
  return near;
}
