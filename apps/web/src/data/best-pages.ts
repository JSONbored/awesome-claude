import { BEST_LISTS, entryByRef, type BestList } from "@/data/entries";
import { listCards } from "@/data/list-cards";
import { bestListItemListJsonLd } from "@/lib/best-list-jsonld-lib";
import { parseEntryRef } from "@/lib/entry-identity";
import { absoluteUrl } from "@/lib/seo";

function pickedEntry(ref: string) {
  const identity = parseEntryRef(ref);
  return identity ? entryByRef(identity.category, identity.slug) : undefined;
}

const pickedEntries = ({ picks }: Pick<BestList, "picks">) =>
  picks.flatMap(({ ref }) => pickedEntry(ref) ?? []);

/** What the index of the best lists shows. */
export function bestIndexPage() {
  const [featured] = BEST_LISTS;
  return {
    lists: BEST_LISTS.map(({ slug, title, subtitle, category, curator, picks }) => ({
      slug,
      title,
      subtitle,
      category,
      curator,
      pickCount: picks.length,
      previewTitles: pickedEntries({ picks: picks.slice(0, 3) }).map((entry) => entry.title),
    })),
    featured: { title: featured.title, ...listCards(pickedEntries(featured)) },
  };
}

export type BestIndexData = ReturnType<typeof bestIndexPage>;

/** What the page of a best list shows, or undefined for a list that does not exist. */
export function bestListPage(slug: string) {
  const list = BEST_LISTS.find((item) => item.slug === slug);
  if (!list) return undefined;
  return {
    list,
    itemList: bestListItemListJsonLd(list, absoluteUrl, (ref) => pickedEntry(ref)?.title ?? ref),
    ...listCards(pickedEntries(list)),
  };
}

export type BestListData = NonNullable<ReturnType<typeof bestListPage>>;
