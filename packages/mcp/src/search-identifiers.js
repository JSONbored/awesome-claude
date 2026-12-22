/**
 * Finds the entry that somebody names by its package, address or repository,
 * as their settings or a README call it: `@playwright/mcp@latest`,
 * `https://mcp.linear.app/mcp`. The connector, the API and the website's own
 * search share this.
 */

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
      .replace(/^www\./, "")
      .replace(/[?#].*$/, "")
      .replace(/\/+$/, "")
      .replace(/\.git$/, "")
      // The page of a package has the name of the package.
      .replace(/^npmjs\.com\/package\/|^pypi\.org\/project\//, "")
      // A folder of a repository, whatever its branch is called.
      .replace(/^(github\.com\/[^/]+\/[^/]+)\/(?:tree|blob)\/[^/]+/, "$1")
      .replace(/\/readme\.md$/, "")
      .replace(/(?!^)(?:@|==|:)[\w.^~*-]*$/, "")
  );
}

// A word that can only be an address or a scoped package. "ci/cd" is neither.
const NAMES_ONE_THING =
  /^(?:[a-z][\w+.-]*:\/\/\S+|@[\w.~-]+\/[\w.~@:^*-]+|[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/\S*)?)$/i;
// What starts a package. After it, a word such as mcp-server-git names one.
const RUNNER = /^(?:npx|bunx|pnpx|uvx|pipx|npm|pnpm|yarn|uv|docker|podman)$/;
const PACKAGE = /^[a-z\d][\w.]*(?:[-/][\w./@:=-]+)$/;
const MAX_NAMES = 5;

/** Whether a query is one address, scoped package or command, and no more. */
export function isIdentifierQuery(query) {
  const text = String(query ?? "").trim();
  return (
    NAMES_ONE_THING.test(text) ||
    (RUNNER.test(text.split(/\s+/)[0]) && queryIdentifiers(text).length > 0)
  );
}

/** The packages and addresses that a query names. */
export function queryIdentifiers(query) {
  const words = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/);
  const command = RUNNER.test(words[0]);
  return (
    words
      .filter(
        (word) =>
          words.length === 1 ||
          NAMES_ONE_THING.test(word) ||
          (command && PACKAGE.test(word)),
      )
      .map(registryIdentifier)
      // An image has the name of its repository.
      .map((identifier) => identifier.replace(/^ghcr\.io\//, "github.com/"))
      .filter((identifier) => identifier.length > 2)
      .slice(0, MAX_NAMES)
  );
}

const CODE_HOST = /^(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/;
// One host for the servers of many projects: it names none of them.
const SHARED_HOST =
  /(?:^|\.)(?:smithery\.ai|composio\.dev|zapier\.com|pipedream\.net|glama\.ai|gitmcp\.io|mcp\.run)$/;
// Where a server answers, below its host.
const ENDPOINT = /^(?:v\d+\/)?(?:mcp|sse)(?:\/(?:mcp|sse))?$/;

/** An identifier with its host and the rest, if it is an address. */
function parts(name) {
  const at = name.indexOf("/");
  const host = at < 0 ? name : name.slice(0, at);
  return host.includes(".") && !host.startsWith("@")
    ? { name, host, path: at < 0 ? "" : name.slice(at + 1) }
    : { name, host: "", path: "" };
}

/**
 * How well a name fits one that an entry has: 2 for the same, 1 for something
 * that belongs to it, such as a folder of its repository or another address of
 * its server, and 0 otherwise.
 */
function fit(asked, known) {
  if (asked.name === known.name) return 2;
  if (!asked.host || asked.host !== known.host || known.exact) return 0;
  if (CODE_HOST.test(asked.host))
    return asked.path.includes("/") &&
      (asked.path.startsWith(`${known.path}/`) ||
        known.path.startsWith(`${asked.path}/`))
      ? 1
      : 0;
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
  const pages = [entry.repoUrl, entry.documentationUrl, entry.docsUrl]
    .map(registryIdentifier)
    .filter(Boolean)
    .map(parts)
    // Another page of the documentation is about something else.
    .map((page) => ({ ...page, exact: !CODE_HOST.test(page.host) }));
  return [...(entry.identifiers ?? []).map(parts), ...pages];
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
