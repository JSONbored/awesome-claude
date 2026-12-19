import type { Entry } from "@/types/registry";
import { entryAttributionLinks } from "@/data/contributors";
import { LinkedEntryAuthor } from "./linked-entry-author";

export function EntryAuthorAttribution({
  entry,
  className,
  showSubmitter,
}: {
  entry: Entry;
  className?: string;
  showSubmitter?: boolean;
}) {
  return (
    <LinkedEntryAuthor
      entry={entry}
      className={className}
      links={entryAttributionLinks(entry)}
      showSubmitter={showSubmitter}
    />
  );
}
