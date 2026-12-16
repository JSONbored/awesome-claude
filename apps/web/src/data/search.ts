import { ENTRIES, entryByRef } from "./entries";
import { sameEntry } from "@/lib/entry-identity";
import type { Entry, EntryRelationType } from "@/types/registry";
import { catalogSearch } from "@/lib/catalog-search";
export * from "@/lib/catalog-search";
export const { filterSearchEntries, countSearchResults, search } = catalogSearch(ENTRIES);

export function getEntry(category: string, slug: string): Entry | undefined {
  return entryByRef(category, slug);
}

export function related(entry: Entry, limit = 4): Entry[] {
  const graphEntries = (entry.relatedEntries ?? [])
    .map((relation) => entryByRef(relation.category, relation.slug))
    .filter((candidate): candidate is Entry => Boolean(candidate))
    .filter((candidate) => candidate.category !== entry.category || candidate.slug !== entry.slug)
    .slice(0, limit);

  if (graphEntries.length > 0) return graphEntries;

  return relatedBySimilarity(entry, ENTRIES, limit);
}

export function relatedBySimilarity(entry: Entry, entries: Entry[], limit = 4): Entry[] {
  return entries
    .filter((candidate) => !sameEntry(candidate, entry))
    .map((e) => {
      let score = 0;
      if (e.category === entry.category) score += 3;
      const overlap = e.tags.filter((t) => entry.tags.includes(t)).length;
      score += overlap * 2;
      return { e, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.e);
}

/**
 * Up to `limit` guide entries that share tags with `entry`, ranked by tag
 * overlap. Deterministic and relevance-constrained — a guide must share at
 * least one tag — so entry pages can surface "how do I use this" next-step
 * links without noise. Returns [] when the entry has no tags or no guide shares
 * one. Ties break on slug for a stable order.
 */
export function relatedGuides(entry: Entry, limit = 3): Entry[] {
  const entryTags = new Set((entry.tags ?? []).map((tag) => tag.toLowerCase()));
  if (entryTags.size === 0) return [];
  return ENTRIES.filter(
    (candidate) => candidate.category === "guides" && !sameEntry(candidate, entry),
  )
    .map((guide) => ({
      guide,
      overlap: guide.tags.filter((tag) => entryTags.has(tag.toLowerCase())).length,
    }))
    .filter((scored) => scored.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.guide.slug.localeCompare(b.guide.slug))
    .slice(0, limit)
    .map((scored) => scored.guide);
}

// Order for surfacing relation groups (most decision-relevant first). "duplicate" is excluded.
const RELATION_ORDER: EntryRelationType[] = [
  "alternative",
  "works-with",
  "complementary",
  "extends",
  "prerequisite",
  "same-project",
  "same-ecosystem",
  "collection-member",
  "related",
];

// Group an entry's graph relations by their typed relation, so the entry page can render labeled
// "Works with" / "Alternatives" / "Prerequisites" sections. Returns [] when there's no graph
// relation data (the caller falls back to the flat related() grid).
export function relatedGroups(
  entry: Entry,
  perGroup = 6,
): { relation: EntryRelationType; entries: Entry[] }[] {
  const byRelation = new Map<EntryRelationType, Entry[]>();
  for (const rel of entry.relatedEntries ?? []) {
    if (rel.relation === "duplicate") continue;
    const candidate = entryByRef(rel.category, rel.slug);
    if (!candidate) continue;
    if (sameEntry(candidate, entry)) continue;
    const list = byRelation.get(rel.relation) ?? [];
    if (!byRelation.has(rel.relation)) byRelation.set(rel.relation, list);
    if (list.length < perGroup && !list.some((e) => sameEntry(e, candidate))) {
      list.push(candidate);
    }
  }
  return RELATION_ORDER.map((relation) => ({
    relation,
    entries: byRelation.get(relation) ?? [],
  })).filter((g) => g.entries.length > 0);
}
