import { describe, expect, it } from "vitest";
import { ENTRIES } from "@/data/entries";
import { browseCard } from "@/data/browse-card";
import { entryAttributionLinks } from "@/data/contributors";
import { entryRef } from "@/lib/entry-identity";
import { getTrustReasons, installRiskLevel } from "@/lib/trust-lib";
import {
  catalogSearch,
  TRUST_SIGNAL_FILTERS,
  type SearchFilters,
} from "@/lib/catalog-search";
import { search, countSearchResults } from "@/data/search";

const cards = ENTRIES.map(browseCard);
const compact = catalogSearch(cards);
describe("browse cards", () => {
  it("preserves risk, trust explanations, attribution and copy options across the directory", () => {
    const drift = ENTRIES.filter((entry, i) => {
      const card = cards[i];
      return (
        installRiskLevel(entry) !== installRiskLevel(card) ||
        JSON.stringify(getTrustReasons(entry)) !==
          JSON.stringify(getTrustReasons(card)) ||
        JSON.stringify(entryAttributionLinks(entry)) !==
          JSON.stringify(entryAttributionLinks(card)) ||
        entry.installCommand !== card.installCommand ||
        entry.configSnippet !== card.configSnippet ||
        entry.fullCopy !== card.fullCopy ||
        entry.harnessVariants !== card.harnessVariants
      );
    });
    expect(drift.map(entryRef)).toEqual([]);
    expect(JSON.stringify(cards).length).toBeLessThan(
      JSON.stringify(ENTRIES).length * 0.85,
    );
  });
  it("keeps the original order and filtered counts, including prefiltered facets", () => {
    const filters: SearchFilters[] = [
      {},
      { q: "github" },
      { q: "pr review" },
      { q: "mcp", platforms: ["codex"] },
      { sort: "title" },
      { sort: "newest" },
      { installable: true },
      ...TRUST_SIGNAL_FILTERS.map((signal) => ({ signal, q: "mcp" })),
    ];
    for (const filter of filters) {
      expect(compact.search(filter).map(entryRef)).toEqual(
        search(filter).map(entryRef),
      );
      const { q, ...rest } = filter;
      const matched = compact.filterSearchEntries({ q });
      expect(compact.countSearchResults(rest, matched)).toBe(
        countSearchResults(filter),
      );
    }
  });
});
