import { ENTRIES, QUALITY_STATS } from "@/data/entries";
import { entryMatchesTrustSignal } from "@/data/search";
import { scoreEntry, type QualityRow } from "@/lib/quality-score-lib";
import { CATEGORIES, type Entry } from "@/types/registry";

const QUEUE_LENGTH = 8;

/** A row of a maintainer's queue, with the two most important of its recommendations. */
const queueRow = ({ entry: { category, slug, title }, score, recommendations }: QualityRow) => ({
  entry: { category, slug, title },
  score,
  recommendations: recommendations.slice(0, 2),
});

/** What the page on the registry's quality shows. */
export function qualityPage() {
  const rows = ENTRIES.map(scoreEntry);
  const isSourceBacked = (entry: Entry) => entryMatchesTrustSignal(entry, "source-backed");
  return {
    total: QUALITY_STATS.totalEntries,
    sourceBacked: ENTRIES.filter(isSourceBacked).length,
    withSafetyNotes: QUALITY_STATS.withSafetyNotes,
    withPrivacyNotes: QUALITY_STATS.withPrivacyNotes,
    improvementQueue: [...rows]
      .sort((a, b) => a.score - b.score)
      .slice(0, QUEUE_LENGTH)
      .map(queueRow),
    trustQueue: rows
      .filter((row) => row.recommendations.length > 0 && row.score >= 60)
      .slice(0, QUEUE_LENGTH)
      .map(queueRow),
    coverage: CATEGORIES.map(({ id, label, blurb }) => {
      const entries = ENTRIES.filter((entry) => entry.category === id);
      const pct = (matches: (entry: Entry) => unknown) =>
        entries.length ? Math.round((entries.filter(matches).length / entries.length) * 100) : 0;
      return {
        id,
        label,
        blurb,
        count: entries.length,
        trustedPct: pct((entry) => entry.trust === "trusted"),
        safetyPct: pct((entry) => entry.safetyNotes),
        sourcedPct: pct(isSourceBacked),
      };
    }),
  };
}

export type QualityData = ReturnType<typeof qualityPage>;
export type QualityQueueRow = QualityData["improvementQueue"][number];
