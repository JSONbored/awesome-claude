import { describe, expect, it } from "vitest";
import { comparisonGuidance } from "@/data/comparison-guidance";
import { comparisonTopics } from "@/data/comparison-topics";
import { getComparison } from "@/data/comparisons";
import { ENTRIES } from "@/data/entries";
import { compareCuratedResolvedEntries } from "@/lib/compare-curated-ui-lib";

describe("category comparison links", () => {
  it("keeps every guide reachable once", () => {
    const linked = Object.values(comparisonTopics)
      .flat()
      .map(({ slug }) => slug);
    expect(linked.sort()).toEqual(Object.keys(comparisonGuidance).sort());
  });

  for (const [category, topics] of Object.entries(comparisonTopics)) {
    for (const { slug } of topics) {
      it(`resolves ${slug} with guidance and sources for every option`, () => {
        const comparison = getComparison(slug)!;
        const guide = comparisonGuidance[slug]!;
        const entries = compareCuratedResolvedEntries(comparison.refs, ENTRIES);
        expect(entries.length).toBeGreaterThan(1);
        expect(
          entries.map((entry) => entry.category + "/" + entry.slug),
        ).toEqual(comparison.refs);
        expect(Object.keys(guide.advice).sort()).toEqual(
          entries.map((entry) => entry.slug).sort(),
        );
        for (const entry of entries) {
          expect(entry.category).toBe(category);
          expect(guide.advice[entry.slug]?.trim()).toBeTruthy();
          expect(entry.docsUrl ?? entry.sourceUrl).toMatch(/^https:\/\//);
        }
      });
    }
  }
});
