/**
 * Pure hub highlight and signal builders.
 *
 * This module derives factual highlight picks, stat breakdowns, and trust posture
 * summaries from registry entry metadata. Nothing here touches the network — given
 * the same entries the output is deterministic.
 *
 * The public surface (`hub-highlights.ts` / `@/lib/hub-highlights`) re-exports
 * everything below so existing imports stay unchanged.
 */

import type { Entry, SourceStatus } from "@/types/registry";
import { TRUST_LABEL, SOURCE_LABEL } from "@/types/registry";

export type HighlightKind =
  "trusted" | "newest" | "documented" | "sourced" | "popular" | "reviewed";

export interface Highlight {
  kind: HighlightKind;
  /** Short human label for the pick, e.g. "Most-trusted pick". */
  label: string;
  /** One-line reason derived from the entry's own fields. */
  reason: string;
  entry: Entry;
}

const SOURCE_RANK: Record<SourceStatus, number> = {
  "first-party": 3,
  "source-backed": 2,
  external: 1,
  unverified: 0,
};

function parseDate(iso: string | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/** A date, because the build writes it: "2 hours ago" would stay on the page. */
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

function pickBest(
  entries: Entry[],
  eligible: (e: Entry) => boolean,
  score: (e: Entry) => number,
): Entry | undefined {
  let best: Entry | undefined;
  let bestScore = -Infinity;
  for (const e of entries) {
    if (!eligible(e)) continue;
    const s = score(e);
    if (s > bestScore) {
      bestScore = s;
      best = e;
    }
  }
  return best;
}

/** A pick as a page shows it: the entry's address and title in place of the entry. */
export type HighlightView = Omit<Highlight, "entry"> & {
  entry: Pick<Entry, "category" | "slug" | "title">;
};

/** What a hub page says about its entries, small enough to come with the page. */
export function hubFacts(entries: Entry[]) {
  return {
    posture: trustPosture(entries),
    stats: hubStats(entries),
    highlights: hubHighlights(entries).map(
      ({ entry: { category, slug, title }, ...pick }): HighlightView => ({
        ...pick,
        entry: { category, slug, title },
      }),
    ),
  };
}

/**
 * Compute up to `limit` distinct, non-overlapping highlight picks for a set of entries.
 * Each pick is a different entry so the strip surfaces breadth, not the same resource
 * four times. Returns [] when there aren't enough entries to be meaningful.
 */
export function hubHighlights(entries: Entry[], limit = 4): Highlight[] {
  if (entries.length < 2) return [];

  const used = new Set<string>();
  const key = (e: Entry) => `${e.category}/${e.slug}`;
  const out: Highlight[] = [];
  const free = (e: Entry | undefined): e is Entry => Boolean(e) && !used.has(key(e!));

  const claim = (
    kind: HighlightKind,
    label: string,
    entry: Entry | undefined,
    reason: (e: Entry) => string,
  ) => {
    if (!entry || used.has(key(entry)) || out.length >= limit) return;
    used.add(key(entry));
    out.push({ kind, label, entry, reason: reason(entry) });
  };

  claim(
    "trusted",
    "Most-trusted pick",
    pickBest(
      entries,
      (e) => free(e) && e.trust === "trusted",
      (e) => SOURCE_RANK[e.source] * 1e6 + parseDate(e.dateAdded) / 1e6,
    ),
    (e) =>
      e.source === "unverified"
        ? `${TRUST_LABEL[e.trust]} trust tier in this set.`
        : `${TRUST_LABEL[e.trust]} trust, ${SOURCE_LABEL[e.source].toLowerCase()} source.`,
  );

  claim(
    "newest",
    "Newest addition",
    pickBest(
      entries,
      (e) => free(e) && parseDate(e.dateAdded) > 0,
      (e) => parseDate(e.dateAdded),
    ),
    (e) => `Added to the directory on ${longDate(e.dateAdded)}.`,
  );

  claim(
    "documented",
    "Safety + privacy documented",
    pickBest(
      entries,
      (e) => free(e) && Boolean(e.safetyNotes) && Boolean(e.privacyNotes),
      (e) => (e.reviewed ? 1 : 0) * 1e6 + parseDate(e.dateAdded) / 1e6,
    ),
    (e) =>
      e.reviewed
        ? "Has safety and privacy notes, maintainer-reviewed."
        : "Has both safety and privacy notes on file.",
  );

  claim(
    "sourced",
    "Strongest provenance",
    pickBest(
      entries,
      (e) => free(e) && (e.source === "first-party" || e.source === "source-backed"),
      (e) => SOURCE_RANK[e.source] * 1e6 + parseDate(e.dateAdded) / 1e6,
    ),
    (e) => `${SOURCE_LABEL[e.source]} provenance — links to a verifiable origin.`,
  );

  claim(
    "popular",
    "Most-starred source repo",
    pickBest(
      entries,
      (e) => free(e) && !e.repoStats?.archived && (e.repoStats?.stars ?? 0) > 0,
      (e) => e.repoStats?.stars ?? 0,
    ),
    (e) => `${(e.repoStats?.stars ?? 0).toLocaleString()} stars on its source repository.`,
  );

  claim(
    "reviewed",
    "Maintainer-reviewed",
    pickBest(
      entries,
      (e) => free(e) && Boolean(e.reviewed),
      (e) => SOURCE_RANK[e.source] * 1e6 + parseDate(e.dateAdded) / 1e6,
    ),
    () => "A maintainer has reviewed its metadata.",
  );

  return out;
}

export interface HubStat {
  key: string;
  label: string;
  count: number;
  pct: number;
}

/** Below this share a signal is one the set rarely records, not a grade worth a bar. */
export const HUB_STAT_MIN_PCT = 10;

/**
 * Count breakdowns for a set of entries — each derived from real fields. Only returns
 * signals that at least HUB_STAT_MIN_PCT of the set carries: a field maintainers rarely
 * record (a maintainer review on six of 1,478 entries) would otherwise headline the
 * panel as "1%" and read as a failing grade rather than a missing field.
 */
export function hubStats(entries: Entry[]): HubStat[] {
  const total = entries.length;
  if (total === 0) return [];
  const pct = (n: number) => Math.round((n / total) * 100);

  const trusted = entries.filter((e) => e.trust === "trusted").length;
  const sourced = entries.filter(
    (e) => e.source === "source-backed" || e.source === "first-party",
  ).length;
  const safety = entries.filter((e) => Boolean(e.safetyNotes)).length;
  const privacy = entries.filter((e) => Boolean(e.privacyNotes)).length;
  const reviewed = entries.filter((e) => Boolean(e.reviewed)).length;

  return [
    { key: "trusted", label: "Trusted tier", count: trusted, pct: pct(trusted) },
    { key: "sourced", label: "Source-backed", count: sourced, pct: pct(sourced) },
    { key: "safety", label: "Safety notes", count: safety, pct: pct(safety) },
    { key: "privacy", label: "Privacy notes", count: privacy, pct: pct(privacy) },
    { key: "reviewed", label: "Reviewed", count: reviewed, pct: pct(reviewed) },
  ].filter((s) => s.count > 0 && s.pct >= HUB_STAT_MIN_PCT);
}

/** Trusted-tier share of a set, derived from real trust fields — used to vary intro copy. */
export function trustPosture(entries: Entry[]): { trusted: number; pct: number } {
  const total = entries.length;
  const trusted = entries.filter((e) => e.trust === "trusted").length;
  return { trusted, pct: total ? Math.round((trusted / total) * 100) : 0 };
}
