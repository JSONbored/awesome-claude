// The order of /api/registry/trending and of the /trending page.

import { sourceRepoShare, sourceRepoShares } from "@/lib/catalog-search";
import { isFirstPartyPackage } from "@/lib/registry-trending-entry-lib";
import { trendingMomentum, type TrendingMomentum } from "@/lib/trending-momentum-lib";
import type { Entry } from "@/types/registry";

type EntryWithSignals = Entry & { repoUpdatedAt?: string | null; githubStars?: number | null };

function momentumInput(entry: EntryWithSignals, shares: ReadonlyMap<string, number>) {
  // Only the listing's own source counts; stats about the directory repo or an
  // upstream reference say nothing about this entry.
  const own = !entry.repoStats?.appliesTo || entry.repoStats.appliesTo === "listing_source_repo";
  const stars = entry.githubStars ?? (own ? entry.repoStats?.stars : null) ?? null;
  return {
    dateAdded: entry.dateAdded,
    repoUpdatedAt: entry.repoUpdatedAt ?? (own ? entry.repoStats?.updatedAt : null) ?? null,
    // The plugins of a marketplace split its stars, as they do in the search.
    stars: stars === null ? null : stars / sourceRepoShare(entry, shares),
    firstPartyPackage: isFirstPartyPackage(entry),
    productionVerified: entry.verificationStatus === "production",
    archived: own && entry.repoStats?.archived === true,
  };
}

/**
 * Those of the entries that are rising, the strongest first. The directory is needed as a
 * whole, because its other listings of a repository share the repository's stars.
 */
export function rankTrending(
  entries: readonly Entry[],
  directory: readonly Entry[],
  nowMs: number = Date.now(),
): Array<TrendingMomentum & { entry: Entry }> {
  const shares = sourceRepoShares(directory);
  return entries
    .map((entry) => ({ entry, ...trendingMomentum(momentumInput(entry, shares), nowMs) }))
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        String(right.entry.dateAdded).localeCompare(String(left.entry.dateAdded)) ||
        String(left.entry.title).localeCompare(String(right.entry.title)),
    );
}
