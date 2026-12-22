/**
 * Thin search-ranking delegates for registry handlers.
 *
 * Keeps registry.js free of direct search-ranking imports while preserving
 * the same function names for in-module use.
 */
import { isIdentifierQuery, queryIdentifiers } from "./search-identifiers.js";
import {
  matchesRegistryPlatform,
  matchesRegistryQuery,
  rankRegistrySearchEntries,
  registrySearchHaystack,
  tokenizeRegistrySearchQuery,
} from "./search-ranking.js";

export function entryMatchesQuery(entry, query) {
  return matchesRegistryQuery(entry, query);
}

export function searchTokens(query) {
  return tokenizeRegistrySearchQuery(query);
}

export function entrySearchText(entry) {
  return registrySearchHaystack(entry);
}

export function rankSearchEntries(entries, query) {
  return rankRegistrySearchEntries(entries, query);
}

// An entry that declares no platforms is client-neutral: MCP servers run in any
// MCP client, and guides, tools and collections are not tied to one. Keep it
// under a platform filter instead of dropping it; only an entry that declares
// other platforms is a mismatch. (The website's browse filter stays strict.)
export function entryMatchesPlatform(entry, platform) {
  if (platform && !(entry?.platforms ?? []).length) return true;
  return matchesRegistryPlatform(entry, platform);
}

// A category, client or filler word alone is not evidence that a specific
// missing resource exists. Keep broad queries intact in the strict pass.
const genericTerms = new Set(
  "a an and the or for in on to with of from my me find show get best ai claude code claude-code codex mcp server servers tool tools skill skills agent agents command commands hook hooks rule rules statusline statuslines guide guides collection collections".split(
    " ",
  ),
);

export function filterEntriesByQuery(entries, query) {
  const matched = entries.filter((entry) => entryMatchesQuery(entry, query));
  // An address or a package that is not listed has no close match: say so.
  if (isIdentifierQuery(query)) return matched;
  // With other words around a name, the query asks for more than its entry.
  if (matched.length && !queryIdentifiers(query).length) return matched;
  // What the names stand for is found already.
  const words = String(query)
    .split(/\s+/)
    .filter((one) => !isIdentifierQuery(one));
  const tokens = searchTokens(words.join(" ")).filter(
    (token) => !genericTerms.has(token),
  );
  const found = new Set(matched);
  // Reuse the normal alias and short-token boundaries for partial matches.
  return entries.filter(
    (entry) =>
      found.has(entry) ||
      tokens.some((token) => entryMatchesQuery(entry, token)),
  );
}
