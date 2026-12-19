import { authorMatchesSubmitter } from "@/lib/contributor-identity";
import type { Entry } from "@/types/registry";

/** Text-only attribution for compact surfaces that must not import registry data modules. */
export function EntryAttributionLabel({
  entry,
  className = "text-xs text-ink-subtle",
  showSubmitter = true,
}: {
  entry: Entry;
  className?: string;
  /** Listing rows name the maker only; the submitter is credited on the entry page. */
  showSubmitter?: boolean;
}) {
  if (
    showSubmitter &&
    entry.submittedBy &&
    !authorMatchesSubmitter(entry.author, entry.submittedBy)
  ) {
    return (
      <span className={className}>
        by <span className="text-ink">{entry.author}</span>
        {" · submitted by "}
        <span className="text-ink">{entry.submittedBy}</span>
      </span>
    );
  }

  return (
    <span className={className}>
      by <span className="text-ink">{entry.author}</span>
    </span>
  );
}
