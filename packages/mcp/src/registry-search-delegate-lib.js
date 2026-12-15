/**
 * Thin search-ranking delegates for registry handlers.
 *
 * Keeps registry.js free of direct search-ranking imports while preserving
 * the same function names for in-module use.
 */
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

export function entryMatchesPlatform(entry, platform) {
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
  if (matched.length) return matched;
  const tokens = searchTokens(query).filter(
    (token) => !genericTerms.has(token),
  );
  if (!tokens.length) return [];
  // Reuse the normal alias and short-token boundaries for partial matches.
  return entries.filter((entry) =>
    tokens.some((token) => entryMatchesQuery(entry, token)),
  );
}
