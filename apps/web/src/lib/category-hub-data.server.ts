import { cache } from "react";

import { categoryHubArtifactPath } from "@/lib/category-hub-paths";
import { categoryItemListJsonLd } from "@/lib/category-itemlist-jsonld-lib";
import { hubHighlights, hubStats } from "@/lib/hub-highlights";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";
import { absoluteUrl } from "@/lib/seo";
import { categoryDescriptions, categoryLabels, categorySeoDescriptions } from "@/lib/site";
import type { Category, Entry } from "@/types/registry";

// Use the same ranking as Browse and serialize only the cards, aggregates, and
// structured data required by this hub. An entry on the page is a Browse card:
// the detail page owns its SEO fields and note lists.
export const buildCategoryHubData = cache(async (category: Category) => {
  const { search } = await import("@/data/search");
  const { cardAttribution } = await import("@/data/contributors");
  const { outlineCard } = await import("@/data/browse-card");
  // One card per entry, so an entry in both the grid and the highlights is
  // serialized once.
  const cards = new Map<Entry, Entry>();
  const card = (entry: Entry) => {
    const existing = cards.get(entry);
    if (existing) return existing;
    const created = outlineCard(entry);
    cards.set(entry, created);
    return created;
  };
  const entries = search({ categories: [category] });
  const label = categoryLabels[category] ?? category;
  const description =
    categorySeoDescriptions[category] ??
    categoryDescriptions[category] ??
    `Browse ${entries.length} source-backed Claude ${label} in the HeyClaude directory.`;
  const top = entries.slice(0, 24).map(card);
  return {
    total: entries.length,
    top,
    attribution: cardAttribution(top),
    highlights: hubHighlights(entries).map((item) => ({ ...item, entry: card(item.entry) })),
    stats: hubStats(entries),
    installableCount: entries.filter((entry) => Boolean(entry.installCommand)).length,
    description,
    itemList: categoryItemListJsonLd(label, description, entries, absoluteUrl),
  };
});

export async function getCategoryHubData(category: Category) {
  const pathname = categoryHubArtifactPath(category);
  const response = await prerenderedAnswer(
    new Request(absoluteUrl(pathname)),
    pathname,
    "application/json",
  );
  if (response?.ok)
    return (await response.json()) as Awaited<ReturnType<typeof buildCategoryHubData>>;
  return buildCategoryHubData(category);
}
