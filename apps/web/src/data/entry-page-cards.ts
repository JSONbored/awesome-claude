import { entryByRef } from "@/data/entries";
import type { EntryPageContext } from "@/data/entry-page-context";
import { parseEntryRef } from "@/lib/entry-identity";

export function resolveEntryPageCards(context: EntryPageContext) {
  return Object.fromEntries(
    Object.entries(context.cardAttribution).map(([ref, attribution]) => {
      const identity = parseEntryRef(ref);
      const entry = identity && entryByRef(identity.category, identity.slug);
      if (!entry) throw new Error(`Missing entry card for ${ref}`);
      return [ref, { entry, attribution }];
    }),
  );
}
