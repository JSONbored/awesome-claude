/**
 * Pure response-building helpers for MCP registry tool handlers.
 */

export const DISCOVERY_RESOURCE_LIMIT = 25;

export function buildSearchRegistryResponse({
  entries,
  args,
  category,
  platform,
  tag,
  trustFilters,
}) {
  return {
    ok: true,
    count: entries.length,
    query: args.query || "",
    category: category || "",
    platform: platform || "",
    tag: tag || "",
    filters: trustFilters,
    entries,
  };
}

// One step per selected entry that publishes any setup asset: a command to
// run, a config to merge, a package to download or a usage snippet. Listing
// only command-based entries left the plan empty for most MCP servers, which
// publish a config. Entries with no asset for the client are left out.
export function buildInstallPlanFromEntries(entries) {
  return entries.flatMap((entry) => {
    const install = entry.install || {};
    const base = {
      key: entry.key,
      title: entry.title,
      category: entry.category,
    };
    if (install.installCommand) {
      return [
        { ...base, step: "command", installCommand: install.installCommand },
      ];
    }
    if (install.configSnippet) {
      const { configSnippet, setupNote, setupLink } = install;
      return [
        {
          ...base,
          step: "config",
          configSnippet,
          ...(setupNote ? { setupNote } : {}),
          ...(setupLink ? { setupLink } : {}),
        },
      ];
    }
    if (install.configHint) {
      return [{ ...base, step: "config", configHint: install.configHint }];
    }
    if (install.downloadUrl) {
      return [{ ...base, step: "download", downloadUrl: install.downloadUrl }];
    }
    if (install.usageSnippet) {
      return [{ ...base, step: "usage", usageSnippet: install.usageSnippet }];
    }
    return [];
  });
}

export function buildPlanWorkflowResponse({
  goal,
  category,
  platform,
  selected,
  installPlan,
  categoryMix,
  trustSummary,
}) {
  return {
    ok: true,
    goal,
    category: category || "",
    platform: platform || "",
    count: selected.length,
    entries: selected,
    installPlan,
    categoryMix,
    trustSummary,
    recommendedNextTools: ["entry", "trust", "compare", "install"],
    plannerNotes: [
      ...(!selected.length
        ? [
            "No matching setup found for these constraints. Check the client name and try a more specific task.",
          ]
        : []),
      "This planner is metadata review only; it is not install approval or malware scanning, and it does not execute or install entries.",
      "The recommended stack's setup steps are in installPlan; still review trust before running anything.",
      "Recommendations are bounded and category-diverse where matching entries allow it.",
      "Prefer source-backed entries with safety/privacy notes for risk-bearing MCP, hooks, skills, commands, and statuslines.",
      "Use entry, trust and compare before relying on any entry.",
    ],
  };
}

export function buildRecommendForTaskResponse({
  task,
  category,
  platform,
  recommendations,
  installPlan,
  trustSummary,
}) {
  return {
    ok: true,
    task,
    category: category || "",
    platform: platform || "",
    count: recommendations.length,
    topPick: recommendations[0]?.key || "",
    recommendations,
    installPlan,
    trustSummary,
    notes: [
      ...(!recommendations.length
        ? [
            "No matching setup found for these constraints. Check the client name and try a more specific task.",
          ]
        : []),
      "Recommendations are ranked by fit for the task and can come from the same category.",
      "This is metadata review only — it does not execute, install, or scan entries. Review trust before running anything.",
      "Use compare to weigh the top picks and trust before relying on any entry.",
    ],
  };
}

export function buildCategoryEntriesPageResponse({
  entries,
  category,
  platform,
  tag,
  query,
  offset,
  limit,
  page,
}) {
  return {
    ok: true,
    category: category || "",
    platform: platform || "",
    tag: tag || "",
    query: query || "",
    total: entries.length,
    count: page.length,
    offset,
    limit,
    nextOffset: offset + limit < entries.length ? offset + limit : null,
    entries: page,
  };
}

export function sortEntriesByUpdatedAt(entries, entryUpdatedAt) {
  return entries.slice().sort((left, right) => {
    const dateCompare = entryUpdatedAt(right).localeCompare(
      entryUpdatedAt(left),
    );
    if (dateCompare !== 0) return dateCompare;
    return String(left.title || "").localeCompare(String(right.title || ""));
  });
}

export function buildRecentUpdatesResponse({
  category,
  platform,
  tag,
  query,
  trustFilters,
  since,
  entries,
}) {
  return {
    ok: true,
    category: category || "",
    platform: platform || "",
    tag: tag || "",
    query: query || "",
    filters: trustFilters || {
      hasSafetyNotes: "all",
      hasPrivacyNotes: "all",
      downloadTrust: "all",
      claimStatus: "all",
      sourceStatus: "all",
    },
    since,
    count: entries.length,
    entries,
  };
}

export function mapRecentUpdateEntries(
  entries,
  toEntrySummary,
  entryUpdatedAt,
) {
  return entries.map((entry) => ({
    ...toEntrySummary(entry),
    updatedAt: entryUpdatedAt(entry),
    updateKind: entry.repoUpdatedAt ? "upstream_update" : "added",
  }));
}

export function buildRelatedEntriesGraphResponse({ target, entries, limit }) {
  // The graph path receives the full related list (its caller does not
  // pre-slice), so count must reflect the returned page, not the input length.
  const page = entries.slice(0, limit);
  return {
    ok: true,
    key: `${target.category}:${target.slug}`,
    relationGraph: true,
    count: page.length,
    entries: page,
  };
}

/**
 * Relation type for a scored (non-graph) related entry.
 *
 * A narrow port of the applicable `relationTypeFor` branches, classified from
 * the `relatedReasons` the scorer already emits: `same_category` plus a shared
 * tag/keyword is the "alternative" case, a shared source host is the
 * "same-ecosystem" case. The collection-member/same-project/category-pair
 * branches depend on evidence the scored path does not compute, so those fall
 * through to the generic "related" rather than being guessed at.
 */
function scoredRelationType(reasons) {
  const list = Array.isArray(reasons) ? reasons : [];
  const sameCategory = list.includes("same_category");
  const sharedTokens = list.some(
    (reason) => reason.startsWith("tag:") || reason.startsWith("keyword:"),
  );
  const sharedDomains = list.some((reason) => reason.startsWith("source:"));

  if (sameCategory && (sharedTokens || sharedDomains)) return "alternative";
  if (sharedDomains) return "same-ecosystem";
  return "related";
}

export function buildRelatedEntriesScoredResponse({ target, entries, limit }) {
  return {
    ok: true,
    key: `${target.category}:${target.slug}`,
    // Mirrors the graph path's `relationGraph: true` so the key is always
    // present and always a boolean, and every entry carries a `relation`,
    // whether or not a relation-graph row existed for the target.
    relationGraph: false,
    count: entries.length,
    entries: entries.slice(0, limit).map((entry) => ({
      ...entry,
      relation: entry.relation || scoredRelationType(entry.relatedReasons),
    })),
  };
}

export function resolveGraphRelatedEntries({
  graphRow,
  searchIndex,
  toEntrySummary,
  limit,
}) {
  // No graph row at all (missing/corrupt graph data) — signal the caller to
  // fall back to the ad-hoc scorer by returning `null`.
  if (!graphRow) return null;
  // A graph row exists but deliberately relates to nothing. That empty
  // `related` array is the relation graph's considered "zero relations"
  // verdict (its builder requires a candidate score >= 18, which excludes bare
  // same-category matches), not missing data. Return an empty array — NOT
  // `null` — so the caller reports a genuine "no related entries" result
  // instead of falling through to the weaker ad-hoc same-category scorer and
  // silently overriding the graph's verdict.
  if (!graphRow.related?.length) return [];
  const searchByKey = new Map(
    searchIndex.map((entry) => [`${entry.category}:${entry.slug}`, entry]),
  );
  return graphRow.related
    .map((relation) => {
      const entry = searchByKey.get(relation.key);
      if (!entry) return null;
      return {
        ...toEntrySummary(entry),
        relation: relation.relation,
        relatedScore: relation.score,
        relatedReasons: relation.reasons || [],
      };
    })
    .filter(Boolean);
}

export function buildDiscoveryRecentResponse({
  entries,
  toEntrySummary,
  entryUpdatedAt,
  limit = DISCOVERY_RESOURCE_LIMIT,
}) {
  const sorted = sortEntriesByUpdatedAt(entries, entryUpdatedAt);
  const mapped = mapRecentUpdateEntries(
    sorted.slice(0, limit),
    toEntrySummary,
    entryUpdatedAt,
  );
  return {
    ok: true,
    kind: "registry-recent",
    schemaVersion: 1,
    limit,
    count: mapped.length,
    entries: mapped,
  };
}

export function buildTrendingResourceResponse({
  payload,
  entries,
  limit = DISCOVERY_RESOURCE_LIMIT,
}) {
  return {
    ok: true,
    kind: "registry-trending",
    schemaVersion: payload?.schemaVersion ?? 1,
    category: payload?.category || "all",
    platform: payload?.platform || "all",
    limit,
    count: entries.length,
    signalsAvailable:
      payload?.signalsAvailable && typeof payload.signalsAvailable === "object"
        ? payload.signalsAvailable
        : null,
    source: "public-api",
    entries,
  };
}

export function buildJobsActiveResourceResponse({
  payload,
  entries,
  limit = DISCOVERY_RESOURCE_LIMIT,
}) {
  return {
    ok: true,
    kind: "jobs-active",
    schemaVersion: payload?.schemaVersion ?? 1,
    limit,
    count: entries.length,
    totalAvailable:
      typeof payload?.totalAvailable === "number"
        ? payload.totalAvailable
        : null,
    source: "public-api",
    entries,
  };
}

export function buildRegistryResourcePayload(
  uri,
  payload,
  jsonMimeType,
  withPublicPolicy,
) {
  return {
    contents: [
      {
        uri: uri || "heyclaude://error",
        mimeType: jsonMimeType,
        text: JSON.stringify(withPublicPolicy(payload)),
      },
    ],
  };
}

export function buildCategoryResourcePayload(
  category,
  entries,
  toEntrySummary,
  { offset = 0, limit = DISCOVERY_RESOURCE_LIMIT } = {},
) {
  const matched = entries.filter((entry) => entry.category === category);
  const start = Math.max(0, offset);
  const page = matched.slice(start, start + limit).map(toEntrySummary);
  return {
    ok: true,
    category,
    total: matched.length,
    limit,
    offset: start,
    count: page.length,
    nextOffset: computeNextOffset(matched.length, start, limit),
    entries: page,
  };
}

export function buildListRegistryResourcesResponse({
  manifest,
  categories,
  discoveryResources,
  jsonMimeType,
}) {
  return {
    resources: [
      {
        uri: "heyclaude://feeds/directory",
        name: "HeyClaude directory index",
        title: "HeyClaude directory index",
        description: "Generated public directory index artifact.",
        mimeType: jsonMimeType,
      },
      ...categories.map((category) => ({
        uri: `heyclaude://category/${category}`,
        name: `HeyClaude ${category} category`,
        title: `HeyClaude ${category}`,
        description: `Generated public ${category} category summary entries.`,
        mimeType: jsonMimeType,
      })),
      ...discoveryResources,
    ],
  };
}

export function buildInstallGuidanceResponse({
  entry,
  platform,
  selectedCompatibility,
  compatibility,
  entryCanonicalUrl,
  entryTrustSummary,
  notes,
}) {
  return {
    ok: true,
    key: `${entry.category}:${entry.slug}`,
    canonicalUrl: entryCanonicalUrl(entry),
    title: entry.title,
    installCommand: entry.installCommand || entry.commandSyntax || "",
    configSnippet: entry.configSnippet || "",
    ...(entry.setupNote ? { setupNote: entry.setupNote } : {}),
    ...(entry.setupLink ? { setupLink: entry.setupLink } : {}),
    usageSnippet: entry.usageSnippet || "",
    downloadUrl: entry.downloadUrl || "",
    documentationUrl: entry.documentationUrl || "",
    repoUrl: entry.repoUrl || "",
    safetyNotes: notes(entry.safetyNotes),
    privacyNotes: notes(entry.privacyNotes),
    trust: entryTrustSummary(entry),
    platform: platform || "",
    selectedCompatibility,
    platformCompatibility: compatibility,
  };
}

export function buildPlatformAdapterUnavailableResponse(platform, slug) {
  return {
    ok: true,
    platform,
    slug,
    adapterAvailable: false,
    message:
      "Agent Skill platforms use the SKILL.md package directly. A generated rule adapter is published for Cursor versions without skill support.",
  };
}

export function buildPlatformAdapterAvailableResponse(slug, adapter) {
  return {
    ok: true,
    platform: "cursor",
    slug,
    adapterAvailable: true,
    adapterPath: `/data/skill-adapters/cursor/${slug}.mdc`,
    content: adapter,
  };
}

export function buildCompatibilityResponse(entry) {
  return {
    ok: true,
    key: `${entry.category}:${entry.slug}`,
    category: entry.category,
    slug: entry.slug,
    platformCompatibility: entry.platformCompatibility,
  };
}

export function buildExplainEntryTrustResponse({
  entry,
  entryCanonicalUrl,
  entryTrustSummary,
}) {
  return {
    ok: true,
    key: `${entry.category}:${entry.slug}`,
    title: entry.title,
    canonicalUrl: entryCanonicalUrl(entry),
    trust: entryTrustSummary(entry),
  };
}

export function buildDistributionFeedsResponse({
  manifest,
  feedIndex,
  platformFeedSlug,
}) {
  return {
    ok: true,
    schemaVersion: manifest.schemaVersion,
    generatedAt: manifest.generatedAt,
    artifacts: manifest.artifacts,
    categories: feedIndex.categories || [],
    platforms: (feedIndex.platforms || []).map((platform) => ({
      ...platform,
      feedSlug: platformFeedSlug(platform.platform),
    })),
  };
}

export function paginateEntries(entries, offset, limit) {
  return entries.slice(offset, offset + limit);
}

export function computeNextOffset(total, offset, limit) {
  return offset + limit < total ? offset + limit : null;
}
