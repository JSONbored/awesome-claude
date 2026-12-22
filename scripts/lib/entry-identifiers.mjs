// What an MCP server is called in someone's settings: its package, or the
// address it runs at. The search index carries both, so that a reader or an
// agent finds the entry of a server that is already set up. Pure, so it can be
// unit-tested.
import { registryIdentifier } from "../../packages/mcp/src/search-identifiers.js";
import { entryPackages } from "./entry-packages.mjs";

const ADDRESS = /https?:\/\/[^\s"'`<>\\),;]+/g;
// Pages about a server, places to download one, and stand-ins for the reader's own.
const NOT_A_SERVER =
  /^(?:(?:[\w-]+\.)*(?:github\.com|githubusercontent\.com|npmjs\.(?:com|org)|pypi\.org|astral\.sh|example\.(?:com|org|net))|docs\..*|localhost|127\..*|0\.0\.0\.0|10\..*|192\.168\..*)$/;

// One host for the servers of many projects: it names none of them.
const MANY_PROJECTS =
  /(?:^|\.)(?:smithery\.ai|composio\.dev|zapier\.com|pipedream\.net|glama\.ai|gitmcp\.io|mcp\.run)$/;

function addresses(entry) {
  const found = `${entry.configSnippet ?? ""}\n${entry.installCommand ?? ""}`;
  return (found.match(ADDRESS) ?? [])
    .map(registryIdentifier)
    .filter((address) => !/[{}$]/.test(address))
    .filter((address) => !NOT_A_SERVER.test(address.split(/[/:]/)[0]));
}

const words = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !/^(?:mcp|servers?)$/.test(word));

/**
 * Gives each MCP entry its `identifiers`. A config can show the server of
 * somebody else as an example, so when several entries name one identifier, it
 * goes to those that share a word with it. An address also brings its host, so
 * that a second address there, such as an older /sse, finds the entry too.
 */
export function addIdentifiers(entries) {
  const claims = new Map();
  for (const entry of entries) {
    if (entry.category !== "mcp") continue;
    const packages = entryPackages(entry).map((key) =>
      key.replace(/^\w+:/, "").toLowerCase(),
    );
    const found = addresses(entry);
    const hosts = found
      .map((address) => address.split("/")[0])
      .filter((host) => !MANY_PROJECTS.test(host));
    for (const identifier of new Set([...packages, ...found, ...hosts]))
      if (!/^your[-_]/.test(identifier))
        claims.set(identifier, [...(claims.get(identifier) ?? []), entry]);
  }
  for (const [identifier, claimants] of claims) {
    const named = words(identifier);
    const owners =
      claimants.length === 1
        ? claimants
        : claimants.filter((entry) =>
            words(entry.slug).some((word) => named.includes(word)),
          );
    for (const entry of owners)
      entry.identifiers = [...(entry.identifiers ?? []), identifier];
  }
}
