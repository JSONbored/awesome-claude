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
