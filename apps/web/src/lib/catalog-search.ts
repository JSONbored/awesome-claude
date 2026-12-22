import { namesEntry, queryIdentifiers } from "@heyclaude/mcp/search-identifiers";
import { accessFacets, splitAccessQuery } from "@/lib/access-facets";
import type { TrustSignalFilter } from "@/lib/trust-signal-filters";
import { expandedTokenCandidates } from "@/lib/search-query-aliases";
import {
  normalizeSearchQuery,
  TOKEN_SPLIT_PATTERN,
  tokenizeSearchQuery,
} from "@/lib/search-query-tokenization";
import type { Category, Entry, Platform, SourceStatus, TrustLevel } from "@/types/registry";

export interface SearchFilters {
  q?: string;
  categories?: Category[];
  platforms?: Platform[];
  trust?: TrustLevel[];
  source?: SourceStatus[];
  signal?: TrustSignalFilter | "";
  installable?: boolean;
  hasSafetyNotes?: boolean;
  sort?: "popular" | "newest" | "title";
}

export { TRUST_SIGNAL_FILTERS, type TrustSignalFilter } from "@/lib/trust-signal-filters";

interface EntrySearchProfile {
  haystack: string;
  words: string[];
  title: string;
  slug: string;
  category: string;
  author: string;
  tags: string[];
  keywords: string[];
  description: string;
}

interface QuerySearchProfile {
  normalizedQuery: string;
  tokens: string[];
  selected: string[];
  /** The packages and addresses that the query names. */
  identifiers: string[];
}

interface PreparedSearchFilters extends SearchFilters {
  queryProfile?: QuerySearchProfile | null;
}

const ENTRY_SEARCH_PROFILES = new WeakMap<Entry, EntrySearchProfile>();

export { normalizeSearchQuery } from "@/lib/search-query-tokenization";

function querySearchProfile(query: string): QuerySearchProfile | null {
  const { selected, text: normalizedQuery } = splitAccessQuery(normalizeSearchQuery(query));
  // "https" is not a word to search for.
  const terms = tokenizeSearchQuery(normalizedQuery.replace(/\bhttps?:\/\//g, ""));
  const meaningful = terms.filter(
    (word) =>
      ![
        "how",
        "can",
        "my",
        "the",
        "to",
        "for",
        "with",
        "in",
        "an",
        "on",
        "using",
        "find",
        "connect",
      ].includes(word),
  );
  const tokens = terms.length >= 3 && meaningful.length ? meaningful : terms;
  if (!tokens.length && !selected.length) return null;
  return { normalizedQuery, tokens, selected, identifiers: queryIdentifiers(normalizedQuery) };
}

function normalizedSearchText(entry: Entry) {
  const submittedBy = entry.submittedBy;
  return [
    entry.category,
    entry.slug,
    entry.title,
    entry.description,
    entry.cardDescription,
    entry.author,
    submittedBy,
    entry.trust,
    entry.source,
    ...(entry.platforms ?? []),
    ...(entry.tags ?? []),
    ...(entry.keywords ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function normalizedFieldTokens(values: (string | undefined)[]) {
  const joined = values.filter(Boolean).join(" ").toLowerCase();
  if (!joined) return [] as string[];
  return [
    ...new Set(
      joined
        .split(TOKEN_SPLIT_PATTERN)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

function entrySearchProfile(entry: Entry) {
  let profile = ENTRY_SEARCH_PROFILES.get(entry);
  if (!profile) {
    const haystack = normalizedSearchText(entry);
    const words = [
      ...new Set(
        haystack
          .split(TOKEN_SPLIT_PATTERN)
          .map((word) => word.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    profile = {
      haystack,
      words,
      title: (entry.title || "").toLowerCase(),
      slug: String(entry.slug || "").toLowerCase(),
      category: String(entry.category || "").toLowerCase(),
      author: `${entry.author || ""} ${entry.submittedBy || ""}`.toLowerCase(),
      tags: normalizedFieldTokens(entry.tags ?? []),
      keywords: normalizedFieldTokens(entry.keywords ?? []),
      description: `${entry.description || ""} ${entry.cardDescription || ""}`.toLowerCase(),
    };
    ENTRY_SEARCH_PROFILES.set(entry, profile);
  }
  return profile;
}

function candidateMatchesText(candidate: string, profile: EntrySearchProfile) {
  if (candidate.length <= 2) {
    return profile.words.some((word) => word === candidate || word.startsWith(candidate));
  }
  return (
    profile.haystack.includes(candidate) || profile.words.some((word) => word.startsWith(candidate))
  );
}

function matchesEntryQueryProfile(entry: Entry, queryProfile: QuerySearchProfile) {
  const { normalizedQuery, tokens, selected, identifiers } = queryProfile;
  if (selected.length && !selected.every((item) => accessFacets(entry).has(item))) return false;
  if (!tokens.length || namesEntry(identifiers, entry) > 0) return true;
  const profile = entrySearchProfile(entry);
  if (
    normalizedQuery.length > 2
      ? profile.haystack.includes(normalizedQuery)
      : candidateMatchesText(normalizedQuery, profile)
  ) {
    return true;
  }

  return tokens.every((token) =>
    expandedTokenCandidates(token).some((candidate) => candidateMatchesText(candidate, profile)),
  );
}

function bestCandidateTokenScore(candidate: string, profile: EntrySearchProfile) {
  let score = 0;
  if (!candidate) return score;

  if (profile.title.includes(candidate)) {
    score = Math.max(score, candidate.length >= 4 ? 48 : 20);
  }
  if (profile.slug === candidate) {
    score = Math.max(score, 36);
  } else if (profile.slug.startsWith(candidate)) {
    score = Math.max(score, 22);
  }
  if (profile.category === candidate) {
    score = Math.max(score, 16);
  }
  if (profile.author.includes(candidate)) {
    score = Math.max(score, 16);
  }
  if (profile.tags.some((tag) => tag === candidate || tag.startsWith(candidate))) {
    score = Math.max(score, 22);
  }
  if (profile.keywords.some((keyword) => keyword === candidate || keyword.startsWith(candidate))) {
    score = Math.max(score, 20);
  }
  if (profile.words.some((word) => word === candidate || word.startsWith(candidate))) {
    score = Math.max(score, candidate.length >= 4 ? 14 : 8);
  } else if (profile.description.includes(candidate)) {
    score = Math.max(score, 6);
  } else if (profile.haystack.includes(candidate)) {
    score = Math.max(score, 3);
  }

  return score;
}

function queryRelevanceScore(entry: Entry, queryProfile: QuerySearchProfile) {
  const profile = entrySearchProfile(entry);
  const { normalizedQuery, tokens, identifiers } = queryProfile;
  let score = 200 * namesEntry(identifiers, entry);

  // A requested resource type should outrank an incidental mention in another category.
  // Keep the other categories available, particularly for sparse queries.
  if (
    tokens.length > 1 &&
    tokens.some((token) => profile.category === token || profile.category === token + "s")
  )
    score += 96;
  if (entry.title.trim().toLowerCase() === normalizedQuery) score += 120;
  if (profile.title.startsWith(normalizedQuery)) score += 100;
  else if (profile.title.includes(normalizedQuery)) score += normalizedQuery.length >= 4 ? 64 : 26;

  if (profile.slug === normalizedQuery) score += 80;
  else if (profile.slug.startsWith(normalizedQuery)) score += 36;

  for (const token of tokens) {
    const candidateScore = expandedTokenCandidates(token).reduce((best, candidate) => {
      const matchScore = bestCandidateTokenScore(candidate, profile);
      return Math.max(best, matchScore);
    }, 0);
    score += candidateScore;
  }

  return score;
}

export function matchesEntryQuery(entry: Entry, query: string) {
  const profile = querySearchProfile(query);
  if (!profile) return !normalizeSearchQuery(query);
  return matchesEntryQueryProfile(entry, profile);
}

function prepareSearchFilters(filters: SearchFilters = {}): PreparedSearchFilters {
  return {
    ...filters,
    q: filters.q ? normalizeSearchQuery(filters.q) : filters.q,
    queryProfile: filters.q ? querySearchProfile(filters.q) : null,
  };
}

export function matchesSearchFilters(entry: Entry, filters: SearchFilters = {}) {
  const prepared = filters as PreparedSearchFilters;
  if (filters.categories?.length && !filters.categories.includes(entry.category)) return false;
  if (
    filters.platforms?.length &&
    !filters.platforms.some((p) => entry.platforms.includes(p) || entry.harness?.includes(p))
  )
    return false;
  if (filters.trust?.length && !filters.trust.includes(entry.trust)) return false;
  if (filters.source?.length && !filters.source.includes(entry.source)) return false;
  if (filters.signal && !entryMatchesTrustSignal(entry, filters.signal)) return false;
  if (filters.installable && !entry.installCommand && !entry.configSnippet && !entry.fullCopy)
    return false;
  if (filters.hasSafetyNotes && !hasSafetyNotes(entry)) return false;
  if (prepared.queryProfile && !matchesEntryQueryProfile(entry, prepared.queryProfile))
    return false;
  if (prepared.q && prepared.queryProfile === null) return false;
  if (filters.q && prepared.queryProfile === undefined && !matchesEntryQuery(entry, filters.q))
    return false;
  return true;
}

function hasSafetyNotes(entry: Entry) {
  return Boolean(entry.safetyNotes || entry.trustSignals?.hasSafetyNotes);
}

function hasPrivacyNotes(entry: Entry) {
  return Boolean(entry.privacyNotes || entry.trustSignals?.hasPrivacyNotes);
}

function hasSourceBackedSignal(entry: Entry) {
  return entry.source === "source-backed" || entry.trustSignals?.sourceStatus === "available";
}

function hasTrustedPackageSignal(entry: Entry) {
  return Boolean(
    entry.packageVerified ||
    entry.downloadTrust === "first-party" ||
    entry.trustSignals?.packageVerified ||
    entry.trustSignals?.packageTrust === "first-party",
  );
}

function hasReviewedSignal(entry: Entry) {
  return Boolean(entry.reviewed || entry.reviewedBy);
}

function hasChecksumSignal(entry: Entry) {
  return Boolean(entry.downloadSha256 || entry.trustSignals?.checksumPresent);
}

export function entryMatchesTrustSignal(entry: Entry, signal: TrustSignalFilter) {
  if (signal === "safety-notes") return hasSafetyNotes(entry);
  if (signal === "privacy-notes") return hasPrivacyNotes(entry);
  if (signal === "source-backed") return hasSourceBackedSignal(entry);
  if (signal === "trusted-package") return hasTrustedPackageSignal(entry);
  if (signal === "reviewed") return hasReviewedSignal(entry);
  if (signal === "checksums") return hasChecksumSignal(entry);
  return false;
}

export function catalogSearch(defaultEntries: Entry[]) {
  function filterSearchEntries(filters: SearchFilters = {}, entries: Entry[] = defaultEntries) {
    const prepared = prepareSearchFilters(filters);
    return entries.filter((entry) => matchesSearchFilters(entry, prepared));
  }

  function countSearchResults(filters: SearchFilters = {}, entries: Entry[] = defaultEntries) {
    const prepared = prepareSearchFilters(filters);
    let count = 0;
    for (const entry of entries) {
      if (matchesSearchFilters(entry, prepared)) count += 1;
    }
    return count;
  }

  function search(filters: SearchFilters = {}, entries: Entry[] = defaultEntries): Entry[] {
    const prepared = prepareSearchFilters(filters);
    const rows = entries.filter((entry) => matchesSearchFilters(entry, prepared));

    const sort = filters.sort ?? "popular";
    if (prepared.queryProfile?.selected.includes("has:review") && sort === "popular")
      return rows.sort((a, b) =>
        (b.maintainerReviewDate || "").localeCompare(a.maintainerReviewDate || ""),
      );
    if (sort === "newest") return rows.sort((a, b) => (a.dateAdded < b.dateAdded ? 1 : -1));
    if (sort === "title") return rows.sort((a, b) => a.title.localeCompare(b.title));

    const profile = prepared.queryProfile;
    const relevance = profile?.tokens.length
      ? new Map(rows.map((entry) => [entry, queryRelevanceScore(entry, profile)]))
      : null;
    // A repository's stars are split by every listing in the catalog that names
    // it, whatever the current filters show.
    const shares = entries === defaultEntries ? defaultShares() : sourceRepoShares(entries);
    const recommended = new Map(rows.map((entry) => [entry, recommendedScore(entry, shares)]));
    rows.sort((a, b) => {
      if (relevance) {
        const relevanceDelta = relevance.get(b)! - relevance.get(a)!;
        if (relevanceDelta !== 0) return relevanceDelta;
      }
      return recommended.get(b)! - recommended.get(a)!;
    });
    return rows;
  }

  let defaultShareCounts: Map<string, number> | null = null;
  function defaultShares() {
    defaultShareCounts ??= sourceRepoShares(defaultEntries);
    return defaultShareCounts;
  }
  return { filterSearchEntries, countSearchResults, search };
}

/**
 * Categories whose listing is the software in its source repository, so that
 * repository's stars say how widely the listing itself is used. A skill, agent,
 * hook or command usually names the upstream project it works with (a NestJS
 * skill names nestjs/nest), whose stars say nothing about the listing.
 */
const STAR_RANKED_CATEGORIES: ReadonlySet<string> = new Set(["mcp", "plugins", "tools"]);

export function isStarRankedCategory(category: string) {
  return STAR_RANKED_CATEGORIES.has(category);
}
/** Star points at which the scale stops: 100,000 stars. */
const MAX_STAR_POINTS = 30;
/**
 * Star points for a listing with no star count to read: no repository (a hosted
 * server), a category stars do not describe, or a build without star data.
 * Equal to a 100-star repository, so an unknown is neither first nor last.
 */
const NEUTRAL_STAR_POINTS = 12;

function sourceRepoKey(entry: Entry) {
  const stats = entry.repoStats;
  if (!stats || stats.appliesTo !== "listing_source_repo") return "";
  return (stats.repository || stats.url || "").toLowerCase();
}

/** How many listings name each source repository. */
export function sourceRepoShares(entries: readonly Entry[]) {
  const shares = new Map<string, number>();
  for (const entry of entries) {
    const key = sourceRepoKey(entry);
    if (key) shares.set(key, (shares.get(key) ?? 0) + 1);
  }
  return shares;
}

/** How many listings this one shares its source repository's stars with. */
export function sourceRepoShare(entry: Entry, shares?: ReadonlyMap<string, number>) {
  return Math.max(1, shares?.get(sourceRepoKey(entry)) ?? 1);
}

/**
 * Six points for each power of ten of source-repository stars, up to 30. A
 * repository several listings share (a monorepo of servers) splits its stars
 * between them. HeyClaude's own packages never take the directory's stars. An
 * archived project gets none, however many it once had.
 */
export function sourceStarPoints(entry: Entry, shares?: ReadonlyMap<string, number>) {
  if (entry.repoStats?.archived) return 0;
  const key = sourceRepoKey(entry);
  const stars = entry.repoStats?.stars;
  if (
    !key ||
    typeof stars !== "number" ||
    stars < 0 ||
    entry.source === "first-party" ||
    !isStarRankedCategory(entry.category)
  ) {
    return NEUTRAL_STAR_POINTS;
  }
  const share = stars / sourceRepoShare(entry, shares);
  return Math.min(MAX_STAR_POINTS, 6 * Math.log10(share + 1));
}

/**
 * The default ("Recommended") order: how complete a listing's evidence is, how
 * many developers star its source repository, then newest first. Votes, views
 * and copy counts never enter it: any visitor can move those. HeyClaude's own
 * packages score like any other source-backed entry; they once took +32
 * (package verification is only recorded for them), which filled the first 67
 * results with the directory's own listings.
 */
export function recommendedScore(entry: Entry, shares?: ReadonlyMap<string, number>) {
  const dateScore = Number.isNaN(Date.parse(entry.dateAdded || ""))
    ? 0
    : Date.parse(entry.dateAdded) / 86_400_000_000_000;
  return (
    (entry.source === "first-party" || entry.source === "source-backed" ? 8 : 0) +
    (entry.safetyNotes ? 6 : 0) +
    (entry.privacyNotes ? 4 : 0) +
    (entry.reviewed ? 4 : 0) +
    sourceStarPoints(entry, shares) +
    dateScore
  );
}
