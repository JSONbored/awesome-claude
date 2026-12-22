// What an MCP server is called in someone's settings: its package, or the
// address it runs at. The search index carries both, so that a reader or an
// agent finds the entry of a server that is already set up. Pure, so it can be
// unit-tested.
import { registryIdentifier } from "../../packages/mcp/src/search-identifiers.js";
import { entryPackages } from "./entry-packages.mjs";

const ADDRESS = /https?:\/\/[^\s"'`<>\\),;]+/g;
// The reader's own machine or network, and stand-ins for it.
const OWN_HOST =
  /^(?:(?:[\w-]+\.)*example\.(?:com|org|net)|localhost|127\..*|0\.0\.0\.0|10\..*|192\.168\..*)$/;
// Pages about a server, and places to download one.
const PAGE =
  /^(?:(?:[\w-]+\.)*(?:github\.com|githubusercontent\.com|npmjs\.(?:com|org)|pypi\.org|astral\.sh)|docs\..*)$/;
// An example of these shows a server of somebody else.
const FOR_OTHERS = /\b(?:gateway|proxy|proxies|aggregator|hub|manager)\b/;

const hostOf = (address) => address.split(/[/:]/)[0];
const addressesIn = (text) =>
  (String(text ?? "").match(ADDRESS) ?? [])
    .map(registryIdentifier)
    .filter(
      (address) =>
        !/[{}$]|\byour[-_]/.test(address) && !OWN_HOST.test(hostOf(address)),
    );

const words = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !/^(?:mcp|servers?)$/.test(word));

/** The packages and addresses in an entry's setup. */
function setupOf(entry) {
  const install = { ...entry, configSnippet: "" };
  const config = { ...entry, installCommand: "" };
  const own = FOR_OTHERS.test([entry.slug, ...(entry.tags ?? [])].join(" "));
  const named = words(entry.slug);
  return [
    ...[install, ...(own ? [] : [config])]
      .flatMap(entryPackages)
      .map((key) => key.replace(/^\w+:/, "").toLowerCase()),
    ...addressesIn(entry.installCommand).filter(
      (address) => !PAGE.test(hostOf(address)),
    ),
    ...(own ? [] : addressesIn(entry.configSnippet)).filter(
      (address) =>
        !PAGE.test(hostOf(address)) || /\/(?:mcp|sse)$/.test(address),
    ),
    // The page can name the address of a server that the config starts locally.
    ...addressesIn(entry.body).filter(
      (address) =>
        /\/(?:mcp|sse)$/.test(address) &&
        words(hostOf(address)).some((word) => named.includes(word)),
    ),
  ];
}

/**
 * Gives each MCP entry its `identifiers`. A config can show the server of
 * somebody else as an example, so when several entries name one identifier, it
 * goes to those that share a word with it.
 */
export function addIdentifiers(entries) {
  const claims = new Map();
  for (const entry of entries) {
    if (entry.category !== "mcp") continue;
    for (const identifier of new Set(setupOf(entry)))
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
