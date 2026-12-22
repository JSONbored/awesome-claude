// What a server or a tool is called in someone's settings and commands: its
// package or image, or the address it runs at. The search index carries them,
// so that a reader or an agent finds the entry of something that is already
// set up. Pure, so it can be unit-tested.
import {
  imageOfCommand,
  packageOfCommand,
} from "../../packages/mcp/src/command-package-lib.js";
import { registryIdentifier } from "../../packages/mcp/src/search-identifiers.js";
import {
  configCommands,
  installCommands,
  parseConfig,
} from "./entry-packages.mjs";

// Up to the end of the address: a sentence goes on behind it with "." or ":".
const ADDRESS = /https?:\/\/[^\s"'`<>\\),;[\]]*[^\s"'`<>\\),;[\].:*]/g;
// The reader's own machine or network, and stand-ins for it.
const OWN_HOST =
  /^(?:(?:[\w-]+\.)*example\.(?:com|org|net)|localhost|127\..*|0\.0\.0\.0|10\..*|192\.168\..*)$|[{}$]|^your\b|\byour[-_]/;
// Pages about a server, and places to download one.
const PAGE =
  /^(?:(?:[\w-]+\.)*(?:github\.com|githubusercontent\.com|npmjs\.(?:com|org)|pypi\.org|astral\.sh)|docs\..*)$/;
const ENDPOINT = /\/(?:mcp|sse)$|^mcp[.-][\w.-]+$/;
// An example of these shows a server of somebody else.
const FOR_OTHERS = /\b(?:gateway|proxy|proxies|aggregator|hub|manager)\b/;

const hostOf = (address) => address.split(/[/:]/)[0];
const pathOf = (address) => address.slice(hostOf(address).length);
const domainOf = (address) => hostOf(address).split(".").slice(-2).join(".");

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

/** The text of a config without the settings and headers of its servers. */
function withoutSettings(snippet) {
  const config = parseConfig(snippet);
  return config
    ? JSON.stringify(config, (key, value) =>
        /^(?:env|headers)$/.test(key) ? undefined : value,
      )
    : snippet;
}

/** The packages, images and addresses in an entry's setup, and on its page. */
function setupOf(entry) {
  const own = !FOR_OTHERS.test([entry.slug, ...(entry.tags ?? [])].join(" "));
  const commands = [
    ...installCommands(entry),
    ...(own ? configCommands(parseConfig(entry.configSnippet)) : []),
  ];
  const programs = commands
    .flatMap((words) => [
      packageOfCommand(words)?.replace(/^\w+:/, ""),
      imageOfCommand(words),
    ])
    .filter(Boolean)
    .map(registryIdentifier);
  if (entry.category !== "mcp") return programs;
  const servers = [
    // NAME=https://... is a setting, not the server.
    ...addressesIn(
      String(entry.installCommand ?? "").replace(/\b[A-Z][A-Z\d_]*=\S+/g, ""),
    ).filter((address) => !PAGE.test(hostOf(address))),
    // Some servers answer at the address of the documentation.
    ...addressesIn(own ? withoutSettings(entry.configSnippet) : "").filter(
      (address) => !PAGE.test(hostOf(address)) || ENDPOINT.test(address),
    ),
  ];
  // The page can name other addresses of the server, such as one for each
  // region, and the one of a server that the setup starts locally. An address
  // that only looks like it belongs to somebody else.
  const hosts = servers.map(hostOf);
  const paths = servers.map(pathOf);
  const settings = addressesIn(own ? entry.configSnippet : "");
  const domains = [...servers, ...settings].map(domainOf);
  const named = words(entry.slug);
  const page = addressesIn(entry.body).filter((address) => {
    const [host, path] = [hostOf(address), pathOf(address)];
    if (hosts.includes(host)) return true;
    const isServer = ENDPOINT.test(address);
    if (isServer && settings.map(hostOf).includes(host)) return true;
    const isLikeSetup = paths.includes(path) && (path || isServer);
    return (
      (hosts.length ? isLikeSetup : isServer) &&
      (domains.includes(domainOf(address)) ||
        words(host).some((word) => named.includes(word)))
    );
  });
  return [...programs, ...servers, ...page];
}

/**
 * Gives each server and tool its `identifiers`. A config can show the server of
 * somebody else as an example, so when several entries name one identifier, it
 * goes to those that share a word with it.
 */
export function addIdentifiers(entries) {
  const claims = new Map();
  for (const entry of entries) {
    // What another entry installs is often a package that it only uses.
    if (!["mcp", "tools"].includes(entry.category)) continue;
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
  // another folder there is not theirs.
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
      entry.sharesRepo = true;
}
