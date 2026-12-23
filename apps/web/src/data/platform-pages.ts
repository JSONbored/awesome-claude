import { listCards } from "@/data/list-cards";
import { search } from "@/data/search";
import { ENTRIES } from "@/data/entries";
import { hubFacts } from "@/lib/hub-highlights";
import { platformCategoryItemListJsonLd } from "@/lib/platform-category-itemlist-jsonld-lib";
import { platformItemListJsonLd } from "@/lib/platform-itemlist-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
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

const LOOK_FIRST = "See what each one does, who makes it and what to know before you install it.";

/** "a, b and c". */
const listText = (words: string[]) => words.join(", ").replace(/, ([^,]+)$/, " and $1");

/** The label of a category, as it stands in a sentence. */
const labelInText = (label: string) =>
  label.startsWith("MCP") ? label : label.charAt(0).toLowerCase() + label.slice(1);
const counted = (count: number, label: string) =>
  `${count} ${count === 1 ? label.replace(/s$/, "") : label}`;

/** What the page of a platform shows, or undefined for an unknown one. */
export function platformPage(platform: string) {
  if (!isPlatform(platform)) return undefined;
  const all = search({ platforms: [platform] });
  const label = PLATFORM_LABEL[platform];
  // Guides and collections are texts about the others.
  const byCategory = CATEGORIES.filter(({ id }) => id !== "guides" && id !== "collections")
    .map((category) => ({
      label: labelInText(category.label),
      count: all.filter((entry) => entry.category === category.id).length,
    }))
    .filter(({ count }) => count)
    .sort((a, b) => b.count - a.count);
  const names = listText(byCategory.slice(0, 3).map((category) => category.label));
  // With one category alone, its own page has that title.
  const heading =
    byCategory.length > 1
      ? `${names.charAt(0).toUpperCase()}${names.slice(1)} for ${label}`
      : `What works with ${label}`;
  const counts = byCategory.slice(0, 5).map((category) => counted(category.count, category.label));
  const description = `For ${label}: ${listText(counts) || counted(all.length, "entries")}. ${LOOK_FIRST}`;
  const shown = CATEGORIES.flatMap(({ id }) =>
    all.filter((entry) => entry.category === id).slice(0, 6),
  );
  return {
    label,
    heading,
    description,
    total: all.length,
    itemList: platformItemListJsonLd(heading, description, all, absoluteUrl),
    ...hubFacts(all),
    ...listCards(shown),
  };
}

export type PlatformData = NonNullable<ReturnType<typeof platformPage>>;

/** What the page of an entry has for an app. */
const SETUP_FORM: Partial<Record<Category, (platform: string) => string>> = {
  mcp: (platform) => `each with its setup for ${platform}`,
  agents: (platform) => `each as the file that ${platform} reads`,
  rules: (platform) => `each as the file that ${platform} reads`,
};

/** A category of a platform shows this many. The directory's own page has the others. */
const SHOWN_IN_CATEGORY = 60;

/** What a category of a platform shows, or undefined if nothing is in it. */
export function platformCategoryPage(platform: string, category: string) {
  if (!isPlatform(platform) || !isCategory(category)) return undefined;
  const entries = search({ platforms: [platform], categories: [category] });
  if (!entries.length) return undefined;
  const platformLabel = PLATFORM_LABEL[platform];
  const categoryLabel = CATEGORIES.find(({ id }) => id === category)!.label;
  const heading = `${categoryLabel} for ${platformLabel}`;
  const form = SETUP_FORM[category]?.(platformLabel);
  const description = `${counted(entries.length, labelInText(categoryLabel))} for ${platformLabel}${form ? `, ${form}` : ""}. ${LOOK_FIRST}`;
  const added = (date: string | undefined) => Date.parse(date || "") || -Infinity;
  const newest = entries.reduce((latest, entry) =>
    added(entry.dateAdded) > added(latest.dateAdded) ? entry : latest,
  );
  return {
    platformLabel,
    categoryLabel,
    heading,
    description,
    total: entries.length,
    newestTitle: added(newest.dateAdded) > -Infinity ? newest.title : undefined,
    itemList: platformCategoryItemListJsonLd(
      heading,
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
