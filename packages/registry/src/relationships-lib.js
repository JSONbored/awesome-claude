/**
 * Pure registry relation inference helpers.
 *
 * This module holds the deterministic scoring/indexing layer used to build
 * per-entry related-entry lists and the registry-wide relation graph. Nothing
 * here touches the filesystem or network — given the same entry snapshot the
 * output is byte-stable, which is what keeps the published relation-graph
 * artifact hash deterministic.
 *
 * The public package surface (`relationships.js`) re-exports everything below
 * so existing `@heyclaude/registry` and `artifacts.js` imports stay unchanged.
 */

// "duplicate" is reserved for explicit curated annotations. Automatic relation
// inference must not treat shared project ownership as a strict duplicate.
export const REGISTRY_RELATION_TYPES = [
  "duplicate",
  "same-project",
  "collection-member",
  "complementary",
  "same-ecosystem",
  "prerequisite",
  "works-with",
  "extends",
  "alternative",
  "related",
];

export const DEFAULT_RELATION_LIMIT = 4;

export const GENERIC_SOURCE_DOMAINS = new Set([
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "npmjs.com",
  "pypi.org",
  "github.io",
  "heyclau.de",
]);

export const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "your",
  "claude",
  "agent",
  "agents",
  "server",
  "tool",
  "tools",
  "guide",
  "workflow",
  "mcp",
  "heyclaude",
  "command",
  "commands",
  "resource",
  "resources",
]);

export function entryKey(entry) {
  return `${entry.category}:${entry.slug}`;
}

export function entryUrl(entry) {
  return `/entry/${entry.category}/${entry.slug}`;
}

export function normalizeToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export function unique(values) {
  return values.filter(
    (value, index, list) => value && list.indexOf(value) === index,
  );
}

export function normalizeUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";

  try {
    const url = new URL(text);
    url.username = "";
    url.password = "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (
        key.toLowerCase().startsWith("utm_") ||
        ["ref", "ref_src", "source", "fbclid", "gclid"].includes(
          key.toLowerCase(),
        )
      ) {
        url.searchParams.delete(key);
      }
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    // Strip trailing slashes before the terminal ".git" so a URL like
    // ".../repo.git/" collapses to the same value as ".../repo.git"; otherwise
    // the ".git$" anchor misses and the two forms produce different repo keys.
    url.pathname = url.pathname
      .replace(/\/+$/, "")
      .replace(/\.git$/, "")
      .toLowerCase();
    url.searchParams.sort();
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function sourceDomain(value) {
  const normalized = normalizeUrl(value);
  if (!normalized) return "";
  // normalizeUrl only returns parseable absolute URLs (or ""), so this cannot throw.
  return new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
}

export function sourceUrls(entry) {
  return unique(
    [
      entry.repoUrl,
      entry.documentationUrl,
      entry.websiteUrl,
      entry.downloadUrl && !String(entry.downloadUrl).startsWith("/")
        ? entry.downloadUrl
        : "",
      ...(Array.isArray(entry.retrievalSources) ? entry.retrievalSources : []),
      // Other first-class, schema-validated source-link fields that
      // content-builder copies onto every entry. Without these, entries that
      // share only a docs/source/package/repository link (or the plural
      // sourceUrls[]) are invisible to relationship candidate-building.
      entry.docsUrl,
      entry.sourceUrl,
      entry.packageUrl,
      entry.repositoryUrl,
      ...(Array.isArray(entry.sourceUrls) ? entry.sourceUrls : []),
    ]
      .map(normalizeUrl)
      .filter(Boolean),
  );
}

export function sourceDomains(entry) {
  return unique(sourceUrls(entry).map(sourceDomain)).filter(
    (domain) => domain && !GENERIC_SOURCE_DOMAINS.has(domain),
  );
}

export function githubRepoKey(entry) {
  const repoUrl = normalizeUrl(entry.repoUrl);
  // normalizeUrl only returns "" or a URL.toString() value, so this is always
  // a parseable absolute URL when non-empty.
  if (!repoUrl) return "";

  const url = new URL(repoUrl);
  if (url.hostname !== "github.com") return "";
  const [owner, repo] = url.pathname.split("/").filter(Boolean);
  if (!owner || !repo) return "";
  return `${owner}/${repo}`;
}

export function textTokens(entry) {
  const values = [
    ...(Array.isArray(entry.tags) ? entry.tags : []),
    ...(Array.isArray(entry.keywords) ? entry.keywords : []),
    entry.title,
  ];
  const tokens = [];

  for (const value of values) {
    for (const token of String(value || "")
      .toLowerCase()
      .split(/[^a-z0-9+#.-]+/)) {
      const trimmed = token.trim();
      if (trimmed.length < 3 || STOP_WORDS.has(trimmed)) continue;
      tokens.push(trimmed);
    }
  }

  return unique(tokens);
}

export function collectionRefs(entry) {
  if (entry.category !== "collections" || !Array.isArray(entry.items)) {
    return [];
  }

  return entry.items
    .map((item) => {
      if (typeof item === "string") {
        const [category, slug] = item.split("/");
        return category && slug ? `${category}:${slug}` : "";
      }
      return item?.category && item?.slug
        ? `${item.category}:${item.slug}`
        : "";
    })
    .filter(Boolean);
}

export function categoryPairKind(target, candidate) {
  const pair = new Set([target.category, candidate.category]);
  if (target.category === candidate.category) return "same-category";
  if (pair.has("collections")) return "collection-adjacent";
  if (pair.has("guides")) return "guide-adjacent";
  // guides is handled above as guide-adjacent, so only tools remains here.
  if (pair.has("mcp") && pair.has("tools")) {
    return "mcp-tooling";
  }
  if (pair.has("commands") && pair.has("hooks")) return "workflow-control";
  if (pair.has("skills") && (pair.has("rules") || pair.has("agents"))) {
    return "workflow-pack";
  }
  return "";
}

export function relationTypeFor(target, candidate, evidence) {
  if (evidence.collectionMember) return "collection-member";
  if (evidence.sameProject) {
    return "same-project";
  }
  // Two entries of one marketplace add to each other more than they compete.
  if (evidence.sameCollection) return "same-ecosystem";
  if (
    target.category === candidate.category &&
    (evidence.sharedTokens.length > 0 || evidence.sharedDomains.length > 0)
  ) {
    return "alternative";
  }
  if (evidence.categoryPair === "collection-adjacent") {
    return "prerequisite";
  }
  if (evidence.categoryPair === "guide-adjacent") {
    return "extends";
  }
  if (
    ["mcp-tooling", "workflow-control", "workflow-pack"].includes(
      evidence.categoryPair,
    )
  ) {
    return "complementary";
  }
  if (evidence.sharedDomains.length > 0) {
    return "same-ecosystem";
  }
  return "related";
}

function relationProfile(entry) {
  const values = (items) => new Set(items.map(normalizeToken).filter(Boolean));
  return {
    entry,
    key: entryKey(entry),
    refs: new Set(collectionRefs(entry)),
    repo: githubRepoKey(entry),
    urls: values(sourceUrls(entry)),
    domains: values(sourceDomains(entry)),
    tokens: values(textTokens(entry)),
  };
}

// A repository with more entries than this is a marketplace or a large pack, and
// being in it does not make two entries one project.
const MAX_PROJECT_ENTRIES = 5;

function relationProfiles(entries) {
  const profiles = entries.map(relationProfile);
  const counts = new Map();
  for (const { repo } of profiles)
    counts.set(repo, (counts.get(repo) ?? 0) + 1);
  for (const profile of profiles)
    if (counts.get(profile.repo) > MAX_PROJECT_ENTRIES) {
      profile.collectionRepo = profile.repo;
      profile.repo = "";
    }
  return profiles;
}

function shared(left, right) {
  const result = [];
  for (const item of left) if (right.has(item)) result.push(item);
  return result;
}

export function scoreCandidate(target, candidate) {
  return scoreProfiles(relationProfile(target), relationProfile(candidate));
}

function scoreProfiles(left, right) {
  if (left.key === right.key) return null;
  const target = left.entry;
  const candidate = right.entry;
  const collectionMember = left.refs.has(right.key) || right.refs.has(left.key);
  const targetRepo = left.repo;
  const sameProject = Boolean(targetRepo) && targetRepo === right.repo;
  const sharedUrls = shared(left.urls, right.urls);
  const sharedDomains = shared(left.domains, right.domains);
  const sharedTokens = shared(left.tokens, right.tokens);
  const categoryPair = categoryPairKind(target, candidate);
  const score =
    (collectionMember ? 100 : 0) +
    (sameProject ? 90 : 0) +
    sharedUrls.length * 70 +
    sharedDomains.length * 16 +
    Math.min(sharedTokens.length, 8) * 4 +
    (target.category === candidate.category ? 10 : 0) +
    (categoryPair ? 6 : 0);

  if (score < 18) return null;

  const evidence = {
    collectionMember,
    sameProject,
    sameCollection:
      Boolean(left.collectionRepo) &&
      left.collectionRepo === right.collectionRepo,
    sharedUrls,
    sharedDomains,
    sharedTokens,
    categoryPair,
  };

  return {
    score,
    relation: relationTypeFor(target, candidate, evidence),
    reasons: unique([
      ...(collectionMember ? ["collection_member"] : []),
      ...(sameProject ? [`same_project:${targetRepo}`] : []),
      ...(sharedUrls.length ? ["shared_source_url"] : []),
      ...sharedDomains.slice(0, 2).map((domain) => `source_domain:${domain}`),
      ...sharedTokens.slice(0, 5).map((token) => `topic:${token}`),
      ...(target.category === candidate.category ? ["same_category"] : []),
      ...(categoryPair && categoryPair !== "same-category"
        ? [`category_pair:${categoryPair}`]
        : []),
    ]).slice(0, 6),
  };
}

export function intersection(left = [], right = []) {
  const rightValues = new Set(right.map(normalizeToken).filter(Boolean));
  return unique(left.map(normalizeToken).filter(Boolean)).filter((value) =>
    rightValues.has(value),
  );
}

export function buildEntryRelations(target, entries, params = {}) {
  const profiles = relationProfiles(entries);
  const key = entryKey(target);
  return rankedRelations(
    profiles.find((profile) => profile.key === key) ?? relationProfile(target),
    profiles,
    params.limit ?? DEFAULT_RELATION_LIMIT,
  );
}

function rankedRelations(target, candidates, limit) {
  return candidates
    .map((profile) => {
      const candidate = profile.entry;
      const scored = scoreProfiles(target, profile);
      if (!scored) return null;
      return {
        key: entryKey(candidate),
        category: candidate.category,
        slug: candidate.slug,
        title: candidate.title,
        relation: scored.relation,
        score: scored.score,
        reasons: scored.reasons,
        url: entryUrl(candidate),
      };
    })
    .filter(Boolean)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      if (left.relation !== right.relation) {
        return (
          REGISTRY_RELATION_TYPES.indexOf(left.relation) -
          REGISTRY_RELATION_TYPES.indexOf(right.relation)
        );
      }
      return left.title.localeCompare(right.title);
    })
    .slice(0, limit);
}

export function buildRegistryRelationGraph(entries, params = {}) {
  const limit = params.limit ?? DEFAULT_RELATION_LIMIT;

  // Category overlap alone scores at most 16. All qualifying pairs share at
  // least one indexed value. Keep the input order for equal-score results.
  // Profiles live only for this build so edits are visible on the next call.
  const profiles = relationProfiles(entries);
  const buckets = new Map();
  function add(key, index) {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(index);
  }
  function keys(profile) {
    return [
      ...(profile.repo ? ["repo:" + profile.repo] : []),
      ...Array.from(profile.urls, (s) => "url:" + s),
      ...Array.from(profile.domains, (s) => "domain:" + s),
      ...Array.from(profile.tokens, (s) => "token:" + s),
    ];
  }
  const indexed = profiles.map(keys);
  profiles.forEach((profile, i) => {
    for (const key of indexed[i]) add(key, i);
    add("entry:" + profile.key, i);
    for (const ref of profile.refs) add("member:" + ref, i);
  });
  const rows = profiles.map((profile, i) => {
    const { entry } = profile;
    const candidates = new Set();
    function collect(key) {
      for (const index of buckets.get(key) || []) candidates.add(index);
    }
    for (const key of indexed[i]) collect(key);
    collect("member:" + profile.key);
    for (const ref of profile.refs) collect("entry:" + ref);
    candidates.delete(i);
    const ordered = [...candidates]
      .sort((a, b) => a - b)
      .map((j) => profiles[j]);
    return {
      key: profile.key,
      category: entry.category,
      slug: entry.slug,
      title: entry.title,
      url: entryUrl(entry),
      related: rankedRelations(profile, ordered, limit),
    };
  });
  const latestEntryDate = entries
    .map((entry) =>
      String(entry.contentUpdatedAt || entry.dateAdded || "").slice(0, 10),
    )
    .filter(Boolean)
    .sort()
    .at(-1);

  return {
    schemaVersion: 1,
    kind: "registry-relation-graph",
    generatedAt:
      params.generatedAt ||
      (latestEntryDate
        ? `${latestEntryDate}T00:00:00.000Z`
        : "1970-01-01T00:00:00.000Z"),
    relationTypes: REGISTRY_RELATION_TYPES,
    maxRelationsPerEntry: limit,
    count: rows.length,
    entries: rows,
  };
}

export function relationLookupFromGraph(graph) {
  return new Map(
    (Array.isArray(graph?.entries) ? graph.entries : []).map((row) => [
      row.key,
      row.related || [],
    ]),
  );
}
