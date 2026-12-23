import { accessFacets } from "@/lib/access-facets";
import { LEFT_OUT } from "@/lib/copy-segmented-lib";
import { installRiskLevel } from "@/lib/trust-lib";
import type { Entry } from "@/types/registry";

// Keep the text used by search, trust checks, preview and copy actions. Detail
// pages own the SEO fields and structured note lists.
export function browseCard(entry: Entry): Entry {
  const card = { ...entry };
  delete card.seoDescription;
  delete card.seoTitle;
  delete card.retrievalSources;
  delete card.platformCompatibility;
  if (card.privacyNotes) delete card.privacyNotesList;
  if (card.safetyNotes) delete card.safetyNotesList;
  return card;
}

/**
 * A card without its long texts, which are more than half of the directory: the notes, the
 * requirements and each setup but the one that the card's button copies. What the lists derive
 * from them comes along. `useFullEntries` reads the texts where a visitor previews or compares
 * an entry.
 */
export function outlineCard(entry: Entry): Entry {
  const { safetyNotesList, privacyNotesList, ...card } = browseCard(entry);
  return {
    ...card,
    outline: true,
    risk: installRiskLevel(entry),
    access: [...accessFacets(entry)],
    ...((card.safetyNotes || safetyNotesList?.length) && { safetyNotes: LEFT_OUT }),
    ...((card.privacyNotes || privacyNotesList?.length) && { privacyNotes: LEFT_OUT }),
    ...(card.prerequisites?.length && { prerequisites: [LEFT_OUT] }),
    ...(card.usageSnippet && { usageSnippet: LEFT_OUT }),
    ...(card.installCommand && card.configSnippet && { configSnippet: LEFT_OUT }),
    ...((card.installCommand || card.configSnippet) && card.fullCopy && { fullCopy: LEFT_OUT }),
    ...(card.harnessVariants && {
      harnessVariants: Object.fromEntries(
        Object.keys(card.harnessVariants).map((harness) => [harness, {}]),
      ),
    }),
  };
}
