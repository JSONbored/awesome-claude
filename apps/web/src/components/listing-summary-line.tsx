import { Fragment } from "react";
import { ListingFlag } from "@/components/listing-flag";
import { resourceCardFlag, resourceCardSummaryParts } from "@/lib/resource-card-summary-lib";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/**
 * What a listing is and where its source stands, in one line of plain text, with a flag only
 * when something is missing. For rows that name no maker; the listing card adds one.
 */
export function ListingSummaryLine({
  entry,
  showCategory = true,
  className,
}: {
  entry: Entry;
  showCategory?: boolean;
  className?: string;
}) {
  const parts = resourceCardSummaryParts(entry, { showCategory });
  const flag = resourceCardFlag(entry);
  if (parts.length === 0 && !flag) return null;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-subtle",
        className,
      )}
    >
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index > 0 ? (
            <span aria-hidden className="opacity-50">
              ·
            </span>
          ) : null}
          <span>{part}</span>
        </Fragment>
      ))}
      {flag ? <ListingFlag flag={flag} /> : null}
    </div>
  );
}
