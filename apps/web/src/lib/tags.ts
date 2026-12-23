/**
 * Tag-grouping surface.
 *
 * The pure grouping helpers live in `tags-lib.ts`. This module binds them to the
 * global `ENTRIES` dataset and keeps the memoized `getAllTagGroups()` cache, so
 * existing `@/lib/tags` imports stay unchanged.
 */
import { ENTRIES } from "@/data/entries";
import { listCards } from "@/data/list-cards";
import { search } from "@/data/search";
import { categorySpread } from "@/lib/category-spread-lib";
import { hubFacts } from "@/lib/hub-highlights";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { toTagView } from "@/lib/tag-view-lib";
import {
  buildTagGroups,
  computeRelatedTags,
  filterIndexableTagGroups,
  findTagGroup,
  type TagGroup,
} from "@/lib/tags-lib";
import type { Entry } from "@/types/registry";

export { tagSlug } from "@/lib/tags-lib";
export type { TagGroup } from "@/lib/tags-lib";

let cache: TagGroup[] | null = null;

export function getAllTagGroups(): TagGroup[] {
  if (!cache) cache = buildTagGroups(ENTRIES);
  return cache;
}

export function getTagGroup(slug: string): TagGroup | undefined {
  return findTagGroup(getAllTagGroups(), slug);
}

// Tags with enough entries to be a non-thin, indexable hub.
export function getIndexableTagGroups(): TagGroup[] {
  return filterIndexableTagGroups(getAllTagGroups());
}

// Tags that most co-occur with this one across its entries — for "related topics" interlinking.
export function relatedTags(slug: string, limit = 8): TagGroup[] {
  return computeRelatedTags(getAllTagGroups(), slug, limit);
}

/** What the index of the tags shows. */
export function tagIndexPage() {
  return { tags: getIndexableTagGroups().map(toTagView) };
}

export type TagIndexData = ReturnType<typeof tagIndexPage>;

let places: Map<Entry, number> | null = null;

/** The entries as the directory recommends them. One entry needs no search for that. */
function recommendedFirst(entries: Entry[]) {
  const place = (entry: Entry) => {
    places ??= new Map(search().map((found, index) => [found, index]));
    return places.get(entry) ?? places.size;
  };
  return [...entries].sort((a, b) => place(a) - place(b));
}

/** A tag's page shows this many entries as cards and names the others. */
const CARDS_ON_TAG_PAGE = 60;

/** What the page of a tag shows, or undefined for a tag that no entry has. */
export function tagPage(tag: string) {
  const group = getTagGroup(tag);
  if (!group) return undefined;
  const { slug, name } = group;
  const entries = recommendedFirst(group.entries);
  return {
    slug,
    name,
    total: entries.length,
    related: relatedTags(slug).map(toTagView),
    spread: categorySpread(group.entries),
    ...hubFacts(group.entries),
    ...listCards(entries.slice(0, CARDS_ON_TAG_PAGE)),
    others: entries.slice(CARDS_ON_TAG_PAGE).map((entry) => ({
      category: entry.category,
      slug: entry.slug,
      title: entry.title,
      flag: resourceCardFlag(entry),
    })),
  };
}

export type TagPageData = NonNullable<ReturnType<typeof tagPage>>;
