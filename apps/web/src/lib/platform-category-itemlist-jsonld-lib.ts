// Pure builder for a platform+category ("for/<platform>/<category>") page's
// schema.org ItemList JSON-LD, split out of the route head(). The ListItem
// mapping is delegated to the shared entry ItemList builder.

import { entryItemListJsonLd, type ItemListEntryRef } from "@/lib/entry-itemlist-jsonld-lib";

/**
 * schema.org ItemList JSON-LD for a platform+category's resources. numberOfItems
 * reflects the full set, itemListElement the first `shown` that the page renders.
 */
export function platformCategoryItemListJsonLd(
  platformLabel: string,
  categoryLabel: string,
  description: string,
  entries: ItemListEntryRef[],
  absoluteUrl: (path: string) => string,
  shown = Infinity,
) {
  return entryItemListJsonLd(
    `Claude ${categoryLabel} for ${platformLabel}`,
    description,
    entries,
    absoluteUrl,
    shown,
  );
}
