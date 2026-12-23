import { listCards } from "@/data/list-cards";
import { search } from "@/data/search";
import { ENTRIES } from "@/data/entries";
import { hubFacts } from "@/lib/hub-highlights";
import { platformCategoryItemListJsonLd } from "@/lib/platform-category-itemlist-jsonld-lib";
import { platformItemListJsonLd } from "@/lib/platform-itemlist-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { categoryLabels } from "@/lib/site";
import { CATEGORIES, PLATFORM_LABEL, type Category, type Platform } from "@/types/registry";

const isPlatform = (id: string): id is Platform => Object.hasOwn(PLATFORM_LABEL, id);
const isCategory = (id: string): id is Category => CATEGORIES.some((item) => item.id === id);

/** How many entries work with each platform. */
export function platformIndexPage() {
  const counts: Partial<Record<Platform, number>> = {};
  for (const { platforms } of ENTRIES)
    for (const platform of platforms ?? []) counts[platform] = (counts[platform] ?? 0) + 1;
  return { counts };
}

export type PlatformIndexData = ReturnType<typeof platformIndexPage>;

/** What the page of a platform shows, or undefined for an unknown one. */
export function platformPage(platform: string) {
  if (!isPlatform(platform)) return undefined;
  const all = search({ platforms: [platform] });
  const label = PLATFORM_LABEL[platform];
  const description = `${all.length} source-backed Claude resources that work with ${label}: MCP servers, agents, skills, hooks, commands, and rules, curated in HeyClaude.`;
  const shown = CATEGORIES.flatMap(({ id }) =>
    all.filter((entry) => entry.category === id).slice(0, 6),
  );
  return {
    label,
    description,
    total: all.length,
    categoryCount: new Set(all.map((entry) => entry.category)).size,
    itemList: platformItemListJsonLd(label, description, all, absoluteUrl),
    ...hubFacts(all),
    ...listCards(shown),
  };
}

export type PlatformData = NonNullable<ReturnType<typeof platformPage>>;

/** A category of a platform shows this many. The directory's own page has the others. */
const SHOWN_IN_CATEGORY = 60;

/** What a category of a platform shows, or undefined if nothing is in it. */
export function platformCategoryPage(platform: string, category: string) {
  if (!isPlatform(platform) || !isCategory(category)) return undefined;
  const entries = search({ platforms: [platform], categories: [category] });
  if (!entries.length) return undefined;
  const platformLabel = PLATFORM_LABEL[platform];
  const categoryLabel = categoryLabels[category] ?? category;
  const description = `${entries.length} source-backed Claude ${categoryLabel} that work with ${platformLabel}, curated and metadata-reviewed in HeyClaude.`;
  const added = (date: string | undefined) => Date.parse(date || "") || -Infinity;
  const newest = entries.reduce((latest, entry) =>
    added(entry.dateAdded) > added(latest.dateAdded) ? entry : latest,
  );
  return {
    platformLabel,
    categoryLabel,
    description,
    total: entries.length,
    newestTitle: added(newest.dateAdded) > -Infinity ? newest.title : undefined,
    itemList: platformCategoryItemListJsonLd(
      platformLabel,
      categoryLabel,
      description,
      entries,
      absoluteUrl,
      SHOWN_IN_CATEGORY,
    ),
    ...hubFacts(entries),
    ...listCards(entries.slice(0, SHOWN_IN_CATEGORY)),
  };
}

export type PlatformCategoryData = NonNullable<ReturnType<typeof platformCategoryPage>>;
