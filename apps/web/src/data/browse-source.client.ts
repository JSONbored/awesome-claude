import cards from "@/generated/browse-cards.json?raw";
import { entryRef } from "@/lib/entry-identity";
import type { EntryAttributionLinks } from "@/lib/contributor-identity";
import type { Entry } from "@/types/registry";

const catalog: { entries: Entry[]; attribution: Record<string, EntryAttributionLinks> } =
  JSON.parse(cards);
export const ENTRIES = catalog.entries;
const cardsByRef = new Map(ENTRIES.map((entry) => [entryRef(entry), entry]));

export function entryByRef(category: string, slug: string) {
  return cardsByRef.get(`${category}/${slug}`);
}

export function entryAttributionLinks(entry: Entry) {
  return catalog.attribution[entryRef(entry)];
}
