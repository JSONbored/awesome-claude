/** Shared search query alias map for registry API filters and entry search. */
export const SEARCH_QUERY_ALIASES: Record<string, readonly string[]> = {
  automation: ["automate", "automated", "qa", "testing"],
  browser: ["chrome", "playwright", "web"],
  cc: ["claude", "claude-code"],
  claude: ["claude-code"],
  design: ["ux", "ui"],
  gh: ["github"],
  ms: ["microsoft"],
  mcp: ["model-context-protocol"],
  msteams: ["teams", "microsoft-teams"],
  pg: ["postgres", "postgresql"],
  postgresql: ["postgres"],
  k8s: ["kubernetes"],
  js: ["javascript"],
  ts: ["typescript"],
  repo: ["repository", "github"],
  repos: ["repository", "github"],
  safe: ["safety", "security", "secure", "trust", "privacy"],
  security: ["safe", "safety", "secure", "trust"],
  skill: ["skills"],
  skills: ["skill"],
  statusline: ["statuslines", "status"],
  statuslines: ["statusline", "status"],
};

function normalizeAliasKey(token: string) {
  return token.trim().toLowerCase();
}

/** Return alias expansions for a token without inheriting prototype property names. */
export function queryAliasExpansions(token: string): string[] {
  const key = normalizeAliasKey(token);
  if (!key || !Object.hasOwn(SEARCH_QUERY_ALIASES, key)) return [];
  return [...SEARCH_QUERY_ALIASES[key]];
}

/** Return the token plus any alias expansions used by search matching. */
export function expandedTokenCandidates(token: string): string[] {
  const key = normalizeAliasKey(token);
  if (!key) return [];
  return [key, ...queryAliasExpansions(key)];
}

/** Flatten alias expansions for a token list. */
export function expandedTokenSet(tokens: ReadonlyArray<string>): Set<string> {
  return new Set(tokens.flatMap((token) => expandedTokenCandidates(token)));
}

// Suggest a single edit only for common terms, and only on an empty results page.
// Browse checks the suggested query against the active filters before showing it.
const vocabulary = [
  "postgres",
  "postgresql",
  "github",
  "typescript",
  "javascript",
  "react",
  "python",
  "kubernetes",
  "review",
  "claude",
  "agent",
  "rules",
  "skill",
  "hooks",
  "server",
  "playwright",
  "supabase",
  "browser",
  "figma",
  "notion",
];

function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

export function correctedQuery(query: string) {
  const lower = query.trim().toLowerCase();
  if (lower.length > 100 || !/^[a-z ]+$/.test(lower)) return null;
  const words = lower.split(" ");
  for (const [index, word] of words.entries()) {
    if (word.length < 4 || vocabulary.includes(word)) continue;
    const matches = vocabulary.filter((candidate) => oneEdit(word, candidate));
    if (matches.length === 1) {
      words[index] = matches[0]!;
      return words.join(" ");
    }
  }
  return null;
}
