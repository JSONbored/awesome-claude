// What an MCP server is called in someone's settings: its package, or the
// address it runs at. The search index carries both, so that a reader or an
// agent finds the entry of a server that is already set up. Pure, so it can be
// unit-tested.
import { registryIdentifier } from "../../packages/mcp/src/search-identifiers.js";
import { entryPackages } from "./entry-packages.mjs";

// Up to the end of the address: a sentence goes on behind it with "." or ":".
const ADDRESS = /https?:\/\/[^\s"'`<>\\),;]*[^\s"'`<>\\),;.:*]/g;
// The reader's own machine or network, and stand-ins for it.
const OWN_HOST =
  /^(?:(?:[\w-]+\.)*example\.(?:com|org|net)|localhost|127\..*|0\.0\.0\.0|10\..*|192\.168\..*)$|[{}$]|^your\b|\byour[-_]/;
// Pages about a server, and places to download one.
const PAGE =
  /^(?:(?:[\w-]+\.)*(?:github\.com|githubusercontent\.com|npmjs\.(?:com|org)|pypi\.org|astral\.sh)|docs\..*)$/;
const ENDPOINT = /\/(?:mcp|sse)$/;
// An example of these shows a server of somebody else.
const FOR_OTHERS = /\b(?:gateway|proxy|proxies|aggregator|hub|manager)\b/;

const hostOf = (address) => address.split(/[/:]/)[0];

/**
 * The addresses in a text. One with a part that the reader fills in, such as
 * https://mcp.example.dev/<team>, ends in a slash: it stands for all below it.
 */
function addressesIn(text) {
  const all = String(text ?? "");
  return [...all.matchAll(ADDRESS)]
    .map(({ 0: address, index }) => {
      const [, start = "", path = "", query] =
        /^(https?:\/\/[^/?#]+)([^?#]*)(.*)$/.exec(address) ?? [];
      const fixed = path.replace(/[^/]*(?:[{}$]|\byour[-_]).*$/i, "");
      const next = query ? "" : all[index + address.length];
      const isOpen = fixed !== path || (next === "<" && path.endsWith("/"));
      const identifier = registryIdentifier(start + fixed);
      return isOpen ? `${identifier}/` : identifier;
    })
    .filter((address) => !OWN_HOST.test(hostOf(address)));
}

const words = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !/^(?:mcp|servers?)$/.test(word));

/** The packages and addresses in an entry's setup, and on its page. */
function setupOf(entry) {
  const install = { ...entry, configSnippet: "" };
  const config = { ...entry, installCommand: "" };
  const own = !FOR_OTHERS.test([entry.slug, ...(entry.tags ?? [])].join(" "));
  const packages = [install, ...(own ? [config] : [])]
    .flatMap(entryPackages)
    .map((key) => key.replace(/^\w+:/, "").toLowerCase());
  const setup = [
    ...addressesIn(entry.installCommand).filter(
      (address) => !PAGE.test(hostOf(address)),
    ),
    // Some servers answer at the address of the documentation.
    ...addressesIn(own ? entry.configSnippet : "").filter(
      (address) => !PAGE.test(hostOf(address)) || ENDPOINT.test(address),
    ),
  ];
  // The page can name other addresses of the server, and the one of a server
  // that the setup starts locally. Another host is another server.
  const hosts = setup.map(hostOf);
  const named = words(entry.slug);
  const page = addressesIn(entry.body).filter((address) =>
    hosts.length
      ? hosts.includes(hostOf(address))
      : ENDPOINT.test(address) &&
        words(hostOf(address)).some((word) => named.includes(word)),
  );
  return [...packages, ...setup, ...page];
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
  // Several entries can link one repository without their folder in it. Then
  // another folder there is not theirs, which "=" in front of its name says.
  const linked = entries
    .filter((entry) => entry.category === "mcp" && entry.repoUrl)
    .map((entry) => ({ entry, name: registryIdentifier(entry.repoUrl) }));
  for (const { entry, name } of linked)
    if (
      linked.some(
        (other) =>
          other.entry !== entry &&
          (other.name === name || other.name.startsWith(`${name}/`)),
      )
    )
      entry.identifiers = [...(entry.identifiers ?? []), `=${name}`];
}
