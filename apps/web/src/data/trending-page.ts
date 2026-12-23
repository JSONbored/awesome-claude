import { ENTRIES } from "@/data/entries";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { rankTrending } from "@/lib/trending-rank-lib";
import { firstOfEachCategory, TRENDING_WINDOW_OPTIONS } from "@/lib/trending-window-lib";

/** What the page of rising entries shows, as of the day of the build. */
export function trendingPage() {
  const asOf = new Date().toISOString().slice(0, 10);
  const today = Date.parse(asOf);
  const ranked = rankTrending(ENTRIES, ENTRIES, today);
  // The first of a category are others in each window: an old entry that is active now
  // takes a place among all of them, but not among those of a week.
  const shown = new Set(
    TRENDING_WINDOW_OPTIONS.flatMap(({ id }) =>
      firstOfEachCategory(
        ranked.map(({ entry }) => entry),
        id,
        today,
      ),
    ),
  );
  return {
    asOf,
    rows: ranked
      .filter(({ entry }) => shown.has(entry))
      .map(({ entry, reasons }) => ({
        category: entry.category,
        slug: entry.slug,
        title: entry.title,
        description: entry.description,
        dateAdded: entry.dateAdded,
        trust: entry.trust,
        source: entry.source,
        flag: resourceCardFlag(entry),
        stars: entry.repoStats?.stars,
        reasons,
      })),
  };
}

export type TrendingData = ReturnType<typeof trendingPage>;
export type TrendingRow = TrendingData["rows"][number];
