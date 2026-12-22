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
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z][\w+.-]*:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .replace(/(?!^)(?:@|==|:)[\w.^~*-]*$/, "");
}

// A word that can only be an address or a scoped package. "ci/cd" is neither.
const NAMES_ONE_THING =
  /^(?:[a-z][\w+.-]*:\/\/\S+|@[\w.~-]+\/[\w.~@:^*-]+|[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/\S*)?)$/i;
// What starts a package. After it, a word such as mcp-server-git names one.
const RUNNER = /^(?:npx|bunx|pnpx|uvx|pipx|npm|pnpm|yarn|uv|docker|podman)$/;
const PACKAGE = /^[a-z\d][\w.]*(?:[-/][\w./@:=-]+)$/;

/** Whether a query is one address or one scoped package, and nothing else. */
export function isIdentifierQuery(query) {
  return NAMES_ONE_THING.test(String(query ?? "").trim());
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
  );
}

const REPOSITORY = /^github\.com\/[^/]+\/[^/]+/;
const KNOWN = new WeakMap();

/** What an entry is called elsewhere: its packages, addresses and repository. */
function identifiersOf(entry) {
  let known = KNOWN.get(entry);
  if (!known) {
    // The repository, or a page in it.
    const repositories = [entry.repoUrl, entry.documentationUrl, entry.docsUrl]
      .map((url) => REPOSITORY.exec(registryIdentifier(url))?.[0])
      .filter(Boolean);
    known = [...new Set([...(entry.identifiers ?? []), ...repositories])];
    KNOWN.set(entry, known);
  }
  return known;
}

/** Whether one of the `asked` identifiers is this entry's own. */
export function namesEntry(asked, entry) {
  return asked.some((name) =>
    identifiersOf(entry).some(
      (known) =>
        known === name ||
        // A page below the address: github.com/owner/name/tree/main
        name.startsWith(`${known}/`) ||
        // The host alone: mcp.linear.app
        (/^[^/]+\.[^/]+$/.test(name) &&
          name !== "github.com" &&
          known.startsWith(`${name}/`)),
    ),
  );
}
