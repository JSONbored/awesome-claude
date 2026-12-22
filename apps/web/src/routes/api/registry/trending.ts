import { createApiFileRoute } from "@/lib/api/file-route";

import { registryTrendingQuerySchema } from "@/lib/api/contracts";
import { createApiHandler, type InferApiQuery } from "@/lib/api/router";
import { entryCommunityTarget, safeCommunitySignalCounts } from "@/lib/community-signals";
import { cachedJsonResponse } from "@/lib/http-cache";
import { safeIntentEventCounts } from "@/lib/intent-events";
import {
  entryCanonicalUrl,
  entrySourceStatus,
  isFirstPartyPackage,
} from "@/lib/registry-trending-entry-lib";
import { entryPlatforms, matchesPlatform } from "@/lib/registry-trending-platform-lib";
import { applySourceRepoSignals } from "@/lib/source-repo-signals.server";
import { trendingMomentum } from "@/lib/trending-momentum-lib";
import { safeVoteCounts } from "@/lib/votes";

import type { Entry } from "@/types/registry";

const entryKey = (entry: Entry) => `${entry.category}:${entry.slug}`;
const communityTarget = (entry: Entry) => entryCommunityTarget(entry.category, entry.slug);

function trendInput(entry: Entry) {
  const withRepo = entry as Entry & { repoUpdatedAt?: string | null; githubStars?: number | null };
  // Only the listing's own source counts; stats about the directory repo or an
  // upstream reference say nothing about this entry.
  const own = !entry.repoStats?.appliesTo || entry.repoStats.appliesTo === "listing_source_repo";
  return {
    dateAdded: entry.dateAdded,
    repoUpdatedAt: withRepo.repoUpdatedAt ?? (own ? entry.repoStats?.updatedAt : null) ?? null,
    stars: withRepo.githubStars ?? (own ? entry.repoStats?.stars : null) ?? null,
    firstPartyPackage: isFirstPartyPackage(entry),
    productionVerified: entry.verificationStatus === "production",
    archived: own && entry.repoStats?.archived === true,
  };
}

async function readStates(entries: Entry[]) {
  const keys = entries.map(entryKey);
  const [votes, community, intent] = await Promise.all([
    safeVoteCounts(keys),
    safeCommunitySignalCounts(
      entries.map((entry) => ({ targetKind: "entry" as const, targetKey: communityTarget(entry) })),
    ),
    safeIntentEventCounts(keys),
  ]);
  return { votes, community, intent };
}

export const GET = createApiHandler("registry.trending", async ({ request, query: parsed }) => {
  const { category, platform, limit } = parsed as InferApiQuery<typeof registryTrendingQuerySchema>;
  const { ENTRIES: entries } = await import("@/data/entries");
  const scopedEntries = entries.filter(
    (entry) => (!category || entry.category === category) && matchesPlatform(entry, platform),
  );
  // Engagement state is reported as availability metadata only; it never ranks.
  const [states, withRepoSignals] = await Promise.all([
    readStates(scopedEntries),
    applySourceRepoSignals(scopedEntries),
  ]);
  const nowMs = Date.now();
  const ranked = withRepoSignals
    .map((entry) => ({ entry, ...trendingMomentum(trendInput(entry), nowMs) }))
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        String(right.entry.dateAdded).localeCompare(String(left.entry.dateAdded)) ||
        String(left.entry.title).localeCompare(String(right.entry.title)),
    )
    .slice(0, limit)
    .map(({ entry, score, reasons }) => ({
      category: entry.category,
      slug: entry.slug,
      title: entry.title,
      description: entry.description,
      canonicalUrl: entryCanonicalUrl(entry),
      platforms: entryPlatforms(entry),
      tags: entry.tags ?? [],
      dateAdded: entry.dateAdded,
      score,
      reasons,
      trustSignals: { sourceStatus: entrySourceStatus(entry) },
    }));

  return cachedJsonResponse(
    request,
    {
      schemaVersion: 1,
      kind: "registry-trending",
      category: category || "all",
      platform: platform || "all",
      limit,
      count: ranked.length,
      signalsAvailable: {
        votes: states.votes.available,
        community: states.community.available,
        intent: states.intent.available,
      },
      entries: ranked,
    },
    { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" } },
  );
});

export const Route = createApiFileRoute("/api/registry/trending")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
