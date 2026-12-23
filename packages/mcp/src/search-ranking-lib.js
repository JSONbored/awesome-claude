/**
 * Pure MCP registry search ranking helpers.
 *
 * Query normalization, alias expansion, platform matching, trust-weighted
 * intent scoring, and ranked search results live here. Nothing touches the
 * network — given the same entry list and query the output is deterministic.
 *
 * The public surface (`search-ranking.js` / `@heyclaude/mcp/search-ranking`)
 * re-exports everything below so existing imports stay unchanged.
 */
import { namesEntry, queryIdentifiers } from "./search-identifiers.js";

const TOKEN_SPLIT_PATTERN = /[^a-z0-9+#.-]+/i;
const MAX_QUERY_LENGTH = 256;
const MAX_QUERY_TOKENS = 12;

const QUERY_ALIASES = {
  automation: ["automate", "automated", "qa", "testing"],
  browser: ["chrome", "playwright", "web"],
  cc: ["claude", "claude-code"],
  claude: ["claude-code"],
  design: ["ux", "ui"],
  gh: ["github"],
  ms: ["microsoft"],
  mcp: ["model-context-protocol"],
  msteams: ["teams", "microsoft-teams"],
  repo: ["repository", "github"],
  repos: ["repository", "github"],
  safe: ["safety", "security", "secure", "trust", "privacy"],
  security: ["safe", "safety", "secure", "trust"],
  skill: ["skills"],
  skills: ["skill"],
  plugin: ["plugins"],
  plugins: ["plugin"],
  statusline: ["statuslines", "status"],
  statuslines: ["statusline", "status"],
};

const PLATFORM_ALIASES = new Map([
  ["claude", "claude-code"],
  ["claude-code", "claude-code"],
  ["claude-desktop", "claude-desktop"],
  ["codex", "codex"],
  ["openai", "codex"],
  ["windsurf", "windsurf"],
  ["devin", "windsurf"],
  ["devin-desktop", "windsurf"],
  ["devin-windsurf", "windsurf"],
  ["gemini", "gemini"],
  ["cursor", "cursor"],
  ["cursor-rules", "cursor"],
  ["vscode", "vscode"],
  ["vs-code", "vscode"],
  ["raycast", "raycast"],
  ["aider", "aider"],
  ["zed", "zed"],
  ["continue", "continue"],
  ["cli", "cli"],
  ["generic-agents", "cli"],
  ["agents", "cli"],
  ["agents-context", "cli"],
  ["agents-md", "cli"],
  ["antigravity", "antigravity"],
]);

const QUERY_INTENT_PROFILES = [
  {
    id: "code review",
    tokens: ["code", "review"],
    categories: ["agents", "commands", "tools", "skills"],
    tags: ["code-review", "review", "pull-request", "quality"],
    keywords: ["code review", "code-review", "pr review", "repository review"],
    titleTerms: ["code review", "review"],
    trustWeighted: true,
  },
  {
    id: "browser automation",
    tokens: ["browser", "automation"],
    categories: ["mcp", "agents", "tools", "guides"],
    platforms: ["claude-code"],
    tags: [
      "browser-automation",
      "browser",
      "chrome",
      "playwright",
      "web-testing",
    ],
    keywords: [
      "browser automation",
      "playwright",
      "chrome",
      "web qa",
      "screenshots",
    ],
    titleTerms: ["browser automation", "browser", "playwright", "chrome"],
    trustWeighted: true,
  },
  {
    id: "safe mcp",
    tokens: ["safe", "mcp"],
    categories: ["mcp", "guides", "skills"],
    tags: ["security", "safety", "privacy", "least-privilege", "trust", "mcp"],
    keywords: ["safe mcp", "mcp security", "least privilege", "trust review"],
    titleTerms: ["mcp security", "safe mcp", "trust"],
    trustWeighted: true,
  },
  {
    id: "design skill",
    tokens: ["design", "skill"],
    categories: ["skills", "agents", "rules"],
    tags: ["design", "ux", "ui", "frontend", "visual-qa"],
    keywords: ["design skill", "ux", "ui", "frontend design", "visual qa"],
    titleTerms: ["design", "ux", "ui"],
  },
  {
    id: "statusline",
    tokens: ["statusline"],
    categories: ["statuslines"],
    tags: ["statusline", "monitoring", "observability", "context", "usage"],
    keywords: ["statusline", "claude code statusline", "workflow visibility"],
    titleTerms: ["statusline"],
    trustWeighted: true,
  },
  {
    id: "raycast",
    tokens: ["raycast"],
    platforms: ["raycast"],
    tags: ["raycast", "launcher", "extension", "productivity"],
    keywords: ["raycast", "raycast extension", "launcher"],
    titleTerms: ["raycast"],
    trustWeighted: true,
  },
];

const SEARCH_REASON_PRIORITY = [
  "exact package or address",
  "same repository or server",
  "query intent",
  "title phrase",
  "slug phrase",
  "intent title",
  "intent tag",
  "intent keyword",
  "intent category",
  "trust intent",
  "source-backed",
  "trusted package",
  "safety notes",
  "privacy notes",
  "title term",
  "slug term",
  "tag match",
  "keyword match",
  "category match",
  "category term",
  "platform match",
  "installable",
  "reviewed",
];

function text(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function textValues(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean);
  }
  const normalized = String(value || "").trim();
  return normalized ? [normalized] : [];
}

function hasTextLikeValue(value) {
  return textValues(value).length > 0;
}

function expandedTokenCandidates(token) {
  const key = String(token || "")
    .trim()
    .toLowerCase();
  if (!key || !Object.hasOwn(QUERY_ALIASES, key)) return [key];
  return [key, ...QUERY_ALIASES[key]];
}

function expandedTokenSet(tokens) {
  return new Set(tokens.flatMap((token) => expandedTokenCandidates(token)));
}

function normalizedSet(values) {
  return new Set((values ?? []).map((value) => text(value)).filter(Boolean));
}

function wordSet(value) {
  return new Set(
    text(value)
      .split(TOKEN_SPLIT_PATTERN)
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  );
}

function someWordStartsWith(words, candidate) {
  for (const word of words) {
    if (word.startsWith(candidate)) return true;
  }
  return false;
}

// Whether a sorted word list holds a word starting with `prefix`: the words that do form one contiguous run that
// begins at the prefix's lower bound, so a binary search finds it without scanning every word.
function sortedWordsHavePrefix(sortedWords, prefix) {
  let low = 0;
  let high = sortedWords.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sortedWords[middle] < prefix) low = middle + 1;
    else high = middle;
  }
  return low < sortedWords.length && sortedWords[low].startsWith(prefix);
}

// candidateMatchesText for a normalized field (already lowercased and trimmed by text()) and its words. Every word is a
// substring of the field, so a word starting with a candidate longer than two characters means the field contains it:
// for those candidates the substring test alone is the same answer, and the words are needed only for the short ones.
function fieldMatchesCandidate(candidate, field, fieldWords) {
  if (candidate.length > 2) return field.includes(candidate);
  return sortedWordsHavePrefix(fieldWords(), candidate);
}

function lazySortedWords(value) {
  let sorted;
  return () => {
    sorted ??= [...wordSet(value)].sort();
    return sorted;
  };
}

// candidateMatchesText for an entry's prepared signals, with the prefix test done on the sorted words. The answer is
// kept per entry and candidate: a query's filter and ranking passes ask the same question of every entry, and the
// tokens of natural-language queries recur across queries. A cacheable entry's map is bounded and goes with it.
const MAX_CANDIDATE_HITS_PER_ENTRY = 512;

function entryMatchesCandidate(candidate, signals) {
  const hits = signals.candidateHits;
  const known = hits?.get(candidate);
  if (known !== undefined) return known;
  const hit = fieldMatchesCandidate(
    candidate,
    signals.haystack,
    signals.sortedWords,
  );
  if (hits) {
    if (hits.size >= MAX_CANDIDATE_HITS_PER_ENTRY) hits.clear();
    hits.set(candidate, hit);
  }
  return hit;
}

function candidateMatchesText(candidate, haystack, words) {
  if (candidate.length <= 2) return someWordStartsWith(words, candidate);
  return haystack.includes(candidate) || someWordStartsWith(words, candidate);
}

// A value's word set, kept per value string: the same titles, slugs, platforms, tags and keywords are matched
// against on every query, and their word sets never change.
const VALUE_WORD_SETS = new Map();
const MAX_VALUE_WORD_SETS = 20_000;

function valueWordSet(value) {
  const key = String(value ?? "");
  let words = VALUE_WORD_SETS.get(key);
  if (!words) {
    words = wordSet(key);
    if (VALUE_WORD_SETS.size >= MAX_VALUE_WORD_SETS) VALUE_WORD_SETS.clear();
    VALUE_WORD_SETS.set(key, words);
  }
  return words;
}

function valueMatchesCandidate(value, candidate) {
  return candidateMatchesText(candidate, value, valueWordSet(value));
}

function setMatchesCandidates(values, candidates) {
  for (const value of values) {
    if (
      candidates.some((candidate) => valueMatchesCandidate(value, candidate))
    ) {
      return true;
    }
  }
  return false;
}

function matchingIntentProfiles(tokens) {
  const candidates = expandedTokenSet(tokens);
  return QUERY_INTENT_PROFILES.filter((profile) =>
    profile.tokens.every((token) => candidates.has(token)),
  );
}

/**
 * Canonical entry URL fields shared by `source.status` and `source.sourceHosts`.
 *
 * This is the union of the historical status list (`documentationUrl`, `docsUrl`,
 * `repoUrl`, `githubUrl`, `sourceUrl`) and the historical hosts list
 * (`documentationUrl`, `repoUrl`, `url`, `canonicalUrl`, `llmsUrl`, `apiUrl`).
 * Keeping one list prevents contradictory trust summaries such as
 * `status: "missing"` with a non-empty `sourceHosts` array.
 */
export const ENTRY_SOURCE_URL_FIELDS = Object.freeze([
  "documentationUrl",
  "docsUrl",
  "repoUrl",
  "githubUrl",
  "sourceUrl",
  "url",
  "canonicalUrl",
  "llmsUrl",
  "apiUrl",
]);

export function entrySourceUrls(entry) {
  return ENTRY_SOURCE_URL_FIELDS.map((field) => entry?.[field]).filter(
    (value) => String(value || "").trim(),
  );
}

// An entry's prepared search text, kept per entry object: registry entries are not mutated, and a caller that
// ranks the same documents on every query (the site's search API keeps its index) then tokenizes each one once.
const ENTRY_SEARCH_SIGNALS = new WeakMap();

function buildEntrySearchSignals(entry) {
  const cacheable = entry !== null && typeof entry === "object";
  const cached = cacheable ? ENTRY_SEARCH_SIGNALS.get(entry) : undefined;
  if (cached) return cached;
  const haystack = normalizedRegistrySearchText(entry);
  const signals = {
    title: text(entry?.title),
    slug: text(entry?.slug),
    category: text(entry?.category),
    tags: normalizedSet(entry?.tags),
    keywords: normalizedSet(entry?.keywords),
    platforms: normalizedSet(entry?.platforms),
    haystack,
  };
  // Word lists are built on first use: most candidates are longer than two characters and need only the text.
  signals.sortedWords = lazySortedWords(haystack);
  signals.titleWords = lazySortedWords(signals.title);
  signals.slugWords = lazySortedWords(signals.slug);
  signals.categoryWords = lazySortedWords(signals.category);
  signals.platformWords = [...signals.platforms].map((platform) => [
    platform,
    lazySortedWords(platform),
  ]);
  if (cacheable) {
    signals.candidateHits = new Map();
    ENTRY_SEARCH_SIGNALS.set(entry, signals);
  }
  return signals;
}

function scoreIntentProfile(entry, signals, profile) {
  let score = 0;
  const reasons = new Set();
  const titleTerms = profile.titleTerms ?? [];

  if (profile.categories?.includes(signals.category)) {
    score += 28;
    reasons.add("intent category");
  }
  if (
    profile.platforms &&
    setMatchesCandidates(signals.platforms, profile.platforms)
  ) {
    score += 24;
    reasons.add("platform match");
  }
  if (profile.tags && setMatchesCandidates(signals.tags, profile.tags)) {
    score += 26;
    reasons.add("intent tag");
  }
  if (
    profile.keywords &&
    setMatchesCandidates(signals.keywords, profile.keywords)
  ) {
    score += 22;
    reasons.add("intent keyword");
  }
  if (titleTerms.some((term) => valueMatchesCandidate(signals.title, term))) {
    score += 24;
    reasons.add("intent title");
  }
  if (profile.trustWeighted) {
    let trustScore = 0;
    if (entrySourceStatusValue(entry) === "available") trustScore += 8;
    if (entryHasSafetyNotes(entry)) trustScore += 8;
    if (entryHasPrivacyNotes(entry)) trustScore += 6;
    if (
      entryPackageTrustValue(entry) === "first-party" ||
      entry.trustSignals?.packageVerified
    ) {
      trustScore += 6;
    }
    score += trustScore;
    if (trustScore > 0) reasons.add("trust intent");
  }
  if (score > 0) reasons.add("query intent");

  return { score, reasons };
}

function rankedSearchReasons(reasons) {
  const priority = new Map(
    SEARCH_REASON_PRIORITY.map((reason, index) => [reason, index]),
  );
  return [...reasons]
    .sort(
      (left, right) =>
        (priority.get(left) ?? 999) - (priority.get(right) ?? 999),
    )
    .slice(0, 12);
}

// A query's normalized form, tokens, each token's alias candidates and matching intent profiles, kept per raw query:
// every entry of a ranking pass scores the same query, so it is tokenized once per query instead of once per entry.
const QUERY_PLANS = new Map();
const MAX_QUERY_PLANS = 256;

function registrySearchQueryPlan(query) {
  const key = String(query ?? "");
  let plan = QUERY_PLANS.get(key);
  if (!plan) {
    const normalizedQuery = normalizeRegistrySearchQuery(key);
    // "https" is not a word to search for.
    const tokens = tokenizeRegistrySearchQuery(
      normalizedQuery.replace(/\bhttps?:\/\//g, ""),
    );
    plan = {
      normalizedQuery,
      tokens,
      identifiers: queryIdentifiers(normalizedQuery),
      candidates: tokens.map((token) => expandedTokenCandidates(token)),
      profiles: matchingIntentProfiles(tokens),
    };
    if (QUERY_PLANS.size >= MAX_QUERY_PLANS) QUERY_PLANS.clear();
    QUERY_PLANS.set(key, plan);
  }
  return plan;
}

export function normalizeRegistrySearchQuery(query) {
  return String(query || "")
    .slice(0, MAX_QUERY_LENGTH)
    .trim()
    .toLowerCase();
}

export function tokenizeRegistrySearchQuery(query) {
  const normalized = normalizeRegistrySearchQuery(query);
  const tokens = [];
  let token = "";

  for (
    let index = 0;
    index < normalized.length && tokens.length < MAX_QUERY_TOKENS;
    index += 1
  ) {
    const char = normalized[index];
    if (/[a-z0-9+#.-]/i.test(char)) {
      token += char.toLowerCase();
      continue;
    }

    if (token.length >= 2) tokens.push(token);
    token = "";
  }

  if (tokens.length < MAX_QUERY_TOKENS && token.length >= 2) tokens.push(token);
  return tokens;
}

export function normalizeRegistryPlatform(value) {
  const normalized = text(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!normalized) return "";
  // Unrecognized input -> "" (matchesRegistryPlatform treats falsy as no filter).
  return PLATFORM_ALIASES.get(normalized) || "";
}

export function normalizedRegistrySearchText(entry) {
  const mcpInstallTargets = entry?.mcpInstallTargets;
  return [
    entry?.category,
    entry?.slug,
    entry?.title,
    entry?.description,
    entry?.cardDescription,
    entry?.author,
    entry?.submittedBy,
    entry?.brandName,
    entry?.brandDomain,
    entry?.verificationStatus,
    entry?.downloadTrust,
    entry?.trust,
    entry?.source,
    ...textValues(entry?.safetyNotes),
    ...textValues(entry?.privacyNotes),
    ...(entry?.platforms ?? []),
    ...(entry?.supportLevels ?? []),
    ...(mcpInstallTargets ?? []),
    ...(entry?.tags ?? []),
    ...(entry?.keywords ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

// The entry's normalized search text, prepared once per entry object (see buildEntrySearchSignals).
export function registrySearchHaystack(entry) {
  return buildEntrySearchSignals(entry).haystack;
}

export function matchesRegistryQuery(entry, query) {
  const { normalizedQuery, tokens, candidates, identifiers } =
    registrySearchQueryPlan(query);
  if (!normalizedQuery) return true;
  if (!tokens.length) return false;

  const signals = buildEntrySearchSignals(entry);
  if (namesEntry(identifiers, entry)) return true;
  if (
    normalizedQuery.length > 2
      ? signals.haystack.includes(normalizedQuery)
      : entryMatchesCandidate(normalizedQuery, signals)
  ) {
    return true;
  }
  return candidates.every((tokenCandidates) =>
    tokenCandidates.some((candidate) =>
      entryMatchesCandidate(candidate, signals),
    ),
  );
}

export function matchesRegistryPlatform(entry, platform) {
  const target = normalizeRegistryPlatform(platform);
  if (!target) return true;
  return (entry?.platforms ?? []).some((item) => text(item) === text(target));
}

export function entryHasSafetyNotes(entry) {
  return Boolean(
    entry?.trustSignals?.hasSafetyNotes || hasTextLikeValue(entry?.safetyNotes),
  );
}

export function entryHasPrivacyNotes(entry) {
  return Boolean(
    entry?.trustSignals?.hasPrivacyNotes ||
    hasTextLikeValue(entry?.privacyNotes),
  );
}

export function entryIsInstallable(entry) {
  return Boolean(
    entry?.installable ||
    entry?.downloadUrl ||
    entry?.installCommand ||
    entry?.configSnippet,
  );
}

export function entryPackageTrustValue(entry) {
  return entry?.downloadTrust || (entry?.downloadUrl ? "external" : "none");
}

export function entrySourceStatusValue(entry) {
  return (
    entry?.trustSignals?.sourceStatus ||
    (entrySourceUrls(entry ?? {}).length ? "available" : "missing")
  );
}

export function entryClaimStatusValue(entry) {
  return entry?.claimStatus || "unclaimed";
}

function scoreRegistrySearchEntrySignals(entry, query) {
  const {
    normalizedQuery,
    tokens,
    candidates: tokenCandidates,
    profiles,
    identifiers,
  } = registrySearchQueryPlan(query);
  if (!tokens.length) return { score: 0, reasonSet: new Set() };

  const signals = buildEntrySearchSignals(entry);
  let score = 0;
  const reasons = new Set();

  const named = namesEntry(identifiers, entry);
  if (named) {
    score += 200 * named;
    reasons.add(
      named === 2 ? "exact package or address" : "same repository or server",
    );
  }
  if (signals.title.includes(normalizedQuery)) {
    score += 90;
    reasons.add("title phrase");
  }
  if (signals.slug.includes(normalizedQuery)) {
    score += 65;
    reasons.add("slug phrase");
  }
  if (signals.category === normalizedQuery) {
    score += 45;
    reasons.add("category match");
  }

  for (const candidates of tokenCandidates) {
    const hasPrefixCandidate = candidates.some((candidate) =>
      sortedWordsHavePrefix(signals.sortedWords(), candidate),
    );

    if (
      candidates.some((candidate) =>
        fieldMatchesCandidate(candidate, signals.title, signals.titleWords),
      )
    ) {
      score += 35;
      reasons.add("title term");
    }
    if (
      candidates.some((candidate) =>
        fieldMatchesCandidate(candidate, signals.slug, signals.slugWords),
      )
    ) {
      score += 28;
      reasons.add("slug term");
    }
    if (candidates.some((candidate) => signals.tags.has(candidate))) {
      score += 24;
      reasons.add("tag match");
    }
    if (candidates.some((candidate) => signals.keywords.has(candidate))) {
      score += 18;
      reasons.add("keyword match");
    }
    if (
      candidates.some((candidate) =>
        fieldMatchesCandidate(
          candidate,
          signals.category,
          signals.categoryWords,
        ),
      )
    ) {
      score += 12;
      reasons.add("category term");
    }
    if (
      candidates.some((candidate) =>
        signals.platformWords.some(([platform, platformWords]) =>
          fieldMatchesCandidate(candidate, platform, platformWords),
        ),
      )
    ) {
      score += 20;
      reasons.add("platform match");
    }
    if (
      candidates.some((candidate) => entryMatchesCandidate(candidate, signals))
    ) {
      score += 4;
    }
    if (hasPrefixCandidate) score += 2;
  }

  if (entryIsInstallable(entry)) {
    score += 4;
    reasons.add("installable");
  }
  if (entrySourceStatusValue(entry) === "available") {
    score += 8;
    reasons.add("source-backed");
  }
  // With an equal fit, a project that is still maintained comes first.
  if (entry?.repoStats?.archived) score -= 20;
  if (
    entryPackageTrustValue(entry) === "first-party" ||
    entry?.trustSignals?.packageVerified
  ) {
    score += 8;
    reasons.add("trusted package");
  }
  if (entryHasSafetyNotes(entry)) {
    score += 4;
    reasons.add("safety notes");
  }
  if (entryHasPrivacyNotes(entry)) {
    score += 4;
    reasons.add("privacy notes");
  }
  if (entryClaimStatusValue(entry) === "verified" || entry?.reviewedBy) {
    score += 4;
    reasons.add("reviewed");
  }
  for (const profile of profiles) {
    const intent = scoreIntentProfile(entry, signals, profile);
    score += intent.score;
    for (const reason of intent.reasons) reasons.add(reason);
  }

  return { score, reasonSet: reasons };
}

export function scoreRegistrySearchEntry(entry, query) {
  const { score, reasonSet } = scoreRegistrySearchEntrySignals(entry, query);
  return { score, reasons: rankedSearchReasons(reasonSet) };
}

// Each ranked item's reasons are ordered when first read: callers keep the first few items of a ranking over the
// whole index, so ordering every entry's reasons up front was most of a long query's cost.
function rankedItem(entry, index, query) {
  const { score, reasonSet } = scoreRegistrySearchEntrySignals(entry, query);
  let reasons;
  return {
    entry,
    index,
    score,
    get reasons() {
      reasons ??= rankedSearchReasons(reasonSet);
      return reasons;
    },
  };
}

export function rankRegistrySearchEntries(entries, query) {
  return entries
    .map((entry, index) => rankedItem(entry, index, query))
    .sort((left, right) => {
      if (left.score !== right.score) return right.score - left.score;
      const dateDelta = String(right.entry?.dateAdded ?? "").localeCompare(
        String(left.entry?.dateAdded ?? ""),
      );
      if (dateDelta !== 0) return dateDelta;
      return left.index - right.index;
    });
}
