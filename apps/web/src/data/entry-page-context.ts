import { COMPARISONS } from "@/data/comparisons";
import { entryAttributionLinks, findContributorForIdentity } from "@/data/contributors";
import { BEST_LISTS, ENTRIES, REGISTRY_ENTRIES } from "@/data/entries";
import { related, relatedGroups, relatedGuides } from "@/data/search";
import { compareEntryInteractiveUiState } from "@/lib/compare-entry-interactive-ui-lib";
import { entryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

export function buildEntryPageContext(entry: Entry) {
  const ref = entryRef(entry);
  const raw = REGISTRY_ENTRIES.find((item) => entryRef(item) === ref);
  const relatedEntries = related(entry);
  const groups = relatedGroups(entry);
  const candidates = groups.find((group) => group.relation === "alternative")?.entries;
  const alternatives = (candidates ?? relatedEntries).slice(0, 3);
  const shown = groups.length ? groups.flatMap((group) => group.entries) : relatedEntries;
  const relatedRefs = new Set(shown.map(entryRef));
  const guides = relatedGuides(entry).filter((guide) => !relatedRefs.has(entryRef(guide)));
  const comparedIn = COMPARISONS.filter(({ refs }) => refs.includes(ref));
  const featuredIn = BEST_LISTS.filter(({ picks }) => picks.some((pick) => pick.ref === ref));
  const compareUi = compareEntryInteractiveUiState(
    entry,
    alternatives,
    comparedIn,
    featuredIn,
    ENTRIES,
  );
  const cards = new Map(
    [...relatedEntries, ...shown, ...guides].map((candidate) => [entryRef(candidate), candidate]),
  );
  const provenanceSubmitter = entry.submittedBy
    ? findContributorForIdentity(
        entry.submittedBy,
        entry.submittedByUrl ?? `https://github.com/${entry.submittedBy}`,
      )?.slug
    : undefined;

  return {
    dates: {
      contentUpdatedAt: raw?.contentUpdatedAt,
      repoUpdatedAt: raw?.repoUpdatedAt,
      verifiedAt: raw?.verifiedAt,
    },
    relatedRefs: relatedEntries.map(entryRef),
    groups: groups.map((group) => ({
      relation: group.relation,
      refs: group.entries.map(entryRef),
    })),
    alternativeRefs: alternatives.map(entryRef),
    guideRefs: guides.map(entryRef),
    comparedIn: comparedIn.map(({ slug, title, refs }) => ({
      slug,
      title,
      entryCount: refs.length,
    })),
    featuredIn: featuredIn.map(({ slug, title, picks }) => ({
      slug,
      title,
      entryCount: picks.length,
    })),
    compareUi,
    attribution: entryAttributionLinks(entry),
    provenanceSubmitter,
    cardAttribution: Object.fromEntries(
      Array.from(cards, ([ref, candidate]) => [ref, entryAttributionLinks(candidate)]),
    ),
  };
}

export type EntryPageContext = ReturnType<typeof buildEntryPageContext>;
