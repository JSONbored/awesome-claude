import { namesEntry, queryIdentifiers } from "@heyclaude/mcp/search-identifiers";
import { programName } from "../../../../integrations/plugin/skills/check-setup/scripts/runs.mjs";
import type { ServerReport } from "@/lib/config-check-lib";
import type { Entry } from "@/types/registry";

type Server = Pick<ServerReport, "words" | "url">;

/**
 * The directory's entry of a server that a config names by its package, image or address.
 * An entry of exactly this one comes before one that has another address of the same server.
 */
export function listingOf(server: Server, servers: readonly Entry[]): Entry | undefined {
  const [command = "", ...args] = server.words;
  const line = server.url || [programName(command), ...args].join(" ");
  const asked = queryIdentifiers(line);
  let near: Entry | undefined;
  for (const entry of servers) {
    const fit = namesEntry(asked, entry);
    if (fit === 2) return entry;
    if (fit) near ??= entry;
  }
  return near;
}
