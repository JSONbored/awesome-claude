import { describe, expect, it } from "vitest";
import { ENTRIES } from "@/data/entries";
import { outlineCard } from "@/data/browse-card";
import { entryAttributionLinks } from "@/data/contributors";
import { entryRef } from "@/lib/entry-identity";
import { accessGroups } from "@/lib/access-facets";
import { LEFT_OUT, variantsForEntry } from "@/lib/copy-segmented-lib";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { installRiskLevel } from "@/lib/trust-lib";
import type { Entry } from "@/types/registry";
import {
  catalogSearch,
  recommendedScore,
  TRUST_SIGNAL_FILTERS,
  type SearchFilters,
} from "@/lib/catalog-search";
import { search, countSearchResults } from "@/data/search";

// A browser gets the outlines as JSON.
const cards: Entry[] = JSON.parse(JSON.stringify(ENTRIES.map(outlineCard)));
const compact = catalogSearch(cards);
const copied = (entry: Entry) =>
  entry.installCommand ?? entry.configSnippet ?? entry.fullCopy;
describe("browse cards", () => {
  it("keep risk, flags, attribution, order and what the card copies", () => {
    const drift = ENTRIES.filter((entry, i) => {
      const card = cards[i];
      return (
        installRiskLevel(entry) !== installRiskLevel(card) ||
        JSON.stringify(resourceCardFlag(entry)) !==
          JSON.stringify(resourceCardFlag(card)) ||
        recommendedScore(entry) !== recommendedScore(card) ||
        JSON.stringify(entryAttributionLinks(entry)) !==
          JSON.stringify(entryAttributionLinks(card)) ||
        copied(entry) !== copied(card)
      );
    });
    expect(drift.map(entryRef)).toEqual([]);
  });

  it("leave out the long texts, which a preview or a comparison reads", () => {
    const size = (entries: Entry[]) => JSON.stringify(entries).length;
    expect(size(cards)).toBeLessThan(size(ENTRIES) * 0.5);
    for (const card of cards) {
      expect(card.outline).toBe(true);
      expect([undefined, LEFT_OUT]).toContain(card.safetyNotes);
      expect(
        variantsForEntry(card).some(({ value }) => value === LEFT_OUT),
      ).toBe(false);
    }
  });

  it("find the same entries by what they need and cost", () => {
    for (const q of accessGroups.flatMap(([, facts]) => Object.keys(facts)))
      expect(compact.search({ q }).map(entryRef), q).toEqual(
        search({ q }).map(entryRef),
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
