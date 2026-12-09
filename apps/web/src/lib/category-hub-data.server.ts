import { cache } from "react";

import { categoryHubArtifactPath } from "@/lib/category-hub-paths";
import { categoryItemListJsonLd } from "@/lib/category-itemlist-jsonld-lib";
import { hubHighlights, hubStats } from "@/lib/hub-highlights";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";
import { absoluteUrl } from "@/lib/seo";
import { categoryDescriptions, categoryLabels, categorySeoDescriptions } from "@/lib/site";
import type { Category } from "@/types/registry";

// Use the same ranking as Browse and serialize only the cards, aggregates, and
// structured data required by this hub.
export const buildCategoryHubData = cache(async (category: Category) => {
  const { search } = await import("@/data/search");
  const entries = search({ categories: [category] });
  const label = categoryLabels[category] ?? category;
  const description =
    categorySeoDescriptions[category] ??
    categoryDescriptions[category] ??
    `Browse ${entries.length} source-backed Claude ${label} in the HeyClaude directory.`;
  return {
    total: entries.length,
    top: entries.slice(0, 24),
    highlights: hubHighlights(entries),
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
