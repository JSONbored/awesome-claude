import { ENTRIES, REGISTRY_GENERATED_AT } from "@/data/entries";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { rankTrending } from "@/lib/trending-rank-lib";

/** So many entries of one category, or a day with many new ones of it would fill the list. */
const PER_CATEGORY = 15;

/** What the page of rising entries shows, as of the build. */
export function trendingPage() {
  const taken = new Map<string, number>();
  const rows = rankTrending(ENTRIES, ENTRIES, Date.parse(REGISTRY_GENERATED_AT)).filter(
    ({ entry: { category } }) => {
      const count = (taken.get(category) ?? 0) + 1;
      taken.set(category, count);
      return count <= PER_CATEGORY;
    },
  );
  return {
    asOf: REGISTRY_GENERATED_AT,
    rows: rows.map(({ entry, reasons }) => ({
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
