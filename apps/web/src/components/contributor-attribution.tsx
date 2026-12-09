import type { Entry } from "@/types/registry";
import { entryAttributionLinks } from "@/data/contributors";
import { LinkedEntryAuthor } from "./linked-entry-author";

export function EntryAuthorAttribution({ entry, className }: { entry: Entry; className?: string }) {
  return (
    <LinkedEntryAuthor entry={entry} className={className} links={entryAttributionLinks(entry)} />
  );
}
