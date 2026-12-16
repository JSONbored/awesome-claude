import { ENTRIES } from "@/data/browse-source";
import { catalogSearch } from "@/lib/catalog-search";
export * from "@/lib/catalog-search";
export const { filterSearchEntries, countSearchResults, search } = catalogSearch(ENTRIES);
