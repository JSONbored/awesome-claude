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
// What starts a package, with the package right behind it.
const COMMAND =
  /^(?:npx|bunx|pnpx|uvx|(?:npm (?:exec|x)|(?:pnpm|yarn) dlx|pipx run|uv tool run|(?:docker|podman) run))(?= )/;
const MAX_NAMES = 5;

const wordsOf = (query) =>
  String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/);

/** Whether a query is one address or one scoped package, and nothing else. */
export function isIdentifierQuery(query) {
  return NAMES_ONE_THING.test(String(query ?? "").trim());
}

/** Whether a query is a command that starts a package. */
export function isCommandQuery(query) {
  return COMMAND.test(wordsOf(query).join(" "));
}

/** The package that a command starts, or the source of a skill that it adds. */
function nameInCommand(words) {
  const start = COMMAND.exec(words.join(" "))?.[0];
  if (!start) return undefined;
  const rest = words
    .slice(start.split(" ").length)
    .filter((word) => !word.startsWith("-"));
  if (/^skills(?:@|$)/.test(rest[0]) && rest[1] === "add")
    return /^[\w.-]+\/[\w.-]+$/.test(rest[2] ?? "")
      ? `github.com/${rest[2]}`
      : rest[2];
  // An option can have a value: docker run -e TOKEN ghcr.io/a/b
  return /run$/.test(start) ? rest.find((word) => word.includes("/")) : rest[0];
}

/** The packages and addresses that a query names. */
export function queryIdentifiers(query) {
  const words = wordsOf(query);
  const command = nameInCommand(words);
  return (
    (
      command
        ? [command]
        : words.filter(
            (word) => words.length === 1 || NAMES_ONE_THING.test(word),
          )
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
  const isBelow = known.path
    ? asked.path.startsWith(`${known.path}/`)
    : known.open;
  if (isBelow) return 1;
  if (CODE_HOST.test(asked.host))
    // The repository of an entry that is one folder in it.
    return asked.path.includes("/") && known.path.startsWith(`${asked.path}/`)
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
  const identifiers = entry.identifiers ?? [];
  const pages = [entry.repoUrl, entry.documentationUrl, entry.docsUrl]
    .map(registryIdentifier)
    .filter(Boolean)
    .map(parts)
    .map((page) => ({
      ...page,
      exact:
        // Another page of the documentation is about something else, and so is
        // another folder of a repository that several entries share.
        !CODE_HOST.test(page.host) || identifiers.includes(`=${page.name}`),
    }));
  return [
    ...identifiers.filter((name) => !name.startsWith("=")).map(parts),
    ...pages,
  ];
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
