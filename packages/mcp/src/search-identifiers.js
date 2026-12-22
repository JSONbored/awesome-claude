/**
 * Finds the entry that somebody names by its package, address or repository,
 * as their settings or a README call it: `@playwright/mcp@latest`,
 * `https://mcp.linear.app/mcp`. The connector, the API and the website's own
 * search share this.
 */
import {
  imageOfCommand,
  packageOfCommand,
  skillSourceOfCommand,
} from "./command-package-lib.js";

/**
 * A package or an address in the form in which two of them are compared:
 * "https://mcp.linear.app/mcp?x=1" is "mcp.linear.app/mcp", and
 * "@playwright/mcp@latest" is "@playwright/mcp".
 */
export function registryIdentifier(value) {
  return (
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/^[a-z][\w+.-]*:\/\//, "")
      .replace(/^github:/, "github.com/")
      .replace(/^www\./, "")
      .replace(/[?#].*$/, "")
      .replace(/\/+$/, "")
      .replace(/\.git$/, "")
      // The page of a package has the name of the package.
      .replace(/^npmjs\.com\/package\/|^pypi\.org\/project\//, "")
      // An image has the name of its repository.
      .replace(/^ghcr\.io\//, "github.com/")
      // A folder of a repository, whatever its branch is called.
      .replace(/^(github\.com\/[^/]+\/[^/]+)\/(?:tree|blob)\/[^/]+/, "$1")
      .replace(/\/readme\.md$/, "")
      .replace(/(?!^)(?:@|==|:)[\w.^~*-]*$/, "")
  );
}

// A word that can only be an address or a scoped package. "ci/cd" is neither.
const NAMES_ONE_THING =
  /^(?:[a-z][\w+.-]*:\/\/\S+|github:[\w.-]+\/\S+|@[\w.~-]+\/[\w.~@:^*-]+|(?:[\w-]+\.)+[a-z][\w-]*(?::\d+)?(?:\/\S*)?)$/i;
const COMMAND =
  /^(?:npx|bunx|pnpx|npm|pnpm|yarn|bun|uvx|uv|pipx|pip3?|docker|podman|claude|codex|gemini) /;
const MAX_NAMES = 5;

// A config can be pasted as JSON: its keys are no words, and its signs and the
// quotes of a command stand around a word, not in it.
const wordsOf = (query) =>
  String(query ?? "")
    .toLowerCase()
    .replace(/"\w+"\s*:/g, " ")
    .split(/[\s"'`,;(){}[\]]+/)
    .filter(Boolean);

/** Whether a query is one address or one scoped package, and nothing else. */
export function isIdentifierQuery(query) {
  return NAMES_ONE_THING.test(String(query ?? "").trim());
}

/** Whether a query begins like a command that starts or adds something. */
export function isCommandQuery(query) {
  return COMMAND.test(wordsOf(query).join(" "));
}

/** The packages and addresses that a query names. */
export function queryIdentifiers(query) {
  const words = wordsOf(query);
  const names = [
    packageOfCommand(words)?.replace(/^\w+:/, ""),
    imageOfCommand(words),
    skillSourceOfCommand(words),
    ...words.filter((word) => words.length === 1 || NAMES_ONE_THING.test(word)),
  ].map(registryIdentifier);
  return [...new Set(names)]
    .filter((name) => name.length > 2)
    .slice(0, MAX_NAMES);
}

const CODE_HOST = /^(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/;
// One host for the servers of many projects: it names none of them.
const SHARED_HOST =
  /(?:^|\.)(?:smithery\.ai|composio\.dev|zapier\.com|pipedream\.net|glama\.ai|gitmcp\.io|mcp\.run)$/;
// How the address of a server ends.
const ENDPOINT = /(?:^|\/)(?:mcp|sse)$/;

/**
 * An identifier with its host and the rest, if it is an address. One that ends
 * in a slash stands for everything below it.
 */
function parts(identifier) {
  const name = identifier.replace(/\/$/, "");
  const at = name.indexOf("/");
  const host = at < 0 ? name : name.slice(0, at);
  const isAddress = host.includes(".") && !host.startsWith("@");
  return {
    name,
    host: isAddress ? host : "",
    path: isAddress && at > 0 ? name.slice(at + 1) : "",
    open: name !== identifier,
  };
}

/**
 * How well a name fits one that an entry has: 2 for the same, 1 for something
 * that belongs to it, such as a page in its repository or another address of its
 * server, and 0 otherwise.
 */
function fit(asked, known) {
  if (asked.name === known.name) return 2;
  if (!asked.host || asked.host !== known.host || known.exact) return 0;
  if (CODE_HOST.test(asked.host)) {
    // A page in the repository, or the repository of an entry that is one
    // folder in it. The page of an owner is neither.
    const [outer, inner] =
      asked.path.length > known.path.length ? [known, asked] : [asked, known];
    return outer.path.includes("/") && inner.path.startsWith(`${outer.path}/`)
      ? 1
      : 0;
  }
  const isBelow = known.path
    ? asked.path.startsWith(`${known.path}/`)
    : known.open;
  if (isBelow) return 1;
  return !SHARED_HOST.test(asked.host) &&
    (!asked.path || ENDPOINT.test(asked.path))
    ? 1
    : 0;
}

const KNOWN = new WeakMap();
const ASKED = new WeakMap();
const cached = (cache, key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** What an entry is called elsewhere: its packages, addresses and pages. */
function identifiersOf(entry) {
  const page = (address, exact) => ({
    ...parts(registryIdentifier(address)),
    exact,
  });
  return [
    ...(entry.identifiers ?? []).map(parts),
    // Another folder of a repository that several entries link is not theirs.
    page(entry.repoUrl, entry.sharesRepo === true),
    // Another page of the documentation is about something else, except in the
    // entry's repository.
    ...[entry.documentationUrl, entry.docsUrl].map((address) =>
      page(
        address,
        entry.sharesRepo === true ||
          !/^https:\/\/(?:github|gitlab)\.com\//.test(address ?? ""),
      ),
    ),
    page(`heyclau.de/entry/${entry.category}/${entry.slug}`, true),
  ].filter(({ name }) => name);
}

/**
 * Whether one of the `asked` identifiers, from `queryIdentifiers`, is this
 * entry's: 2 for its own name, 1 for something that belongs to it, 0 for none.
 */
export function namesEntry(asked, entry) {
  if (!asked.length) return 0;
  const names = cached(ASKED, asked, () => asked.map(parts));
  const known = cached(KNOWN, entry, () => identifiersOf(entry));
  let best = 0;
  for (const name of names)
    for (const one of known) {
      const found = fit(name, one);
      if (found === 2) return 2;
      if (found) best = found;
    }
  return best;
}
