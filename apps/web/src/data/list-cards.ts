import { outlineCard } from "@/data/browse-card";
import { cardAttribution } from "@/data/contributors";
import type { Entry } from "@/types/registry";

/**
 * What a page needs to show these entries as cards. A loader returns it, so the
 * cards come with the page and the browser does not load the whole registry.
 */
export function listCards(entries: Entry[]) {
  return { entries: entries.map(outlineCard), attribution: cardAttribution(entries) };
}
