import { TriangleAlert } from "lucide-react";
import type { ResourceCardFlag } from "@/lib/resource-card-summary-lib";
import { cn } from "@/lib/utils";

/** The one exception a listing raises, shown only when something is missing. */
export function ListingFlag({ flag, className }: { flag: ResourceCardFlag; className?: string }) {
  return (
    <span
      title={flag.detail}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none text-ink",
        flag.tone === "danger" ? "bg-trust-blocked/15" : "bg-trust-review/20",
        className,
      )}
    >
      <TriangleAlert
        className={cn(
          "h-3 w-3",
          flag.tone === "danger" ? "text-trust-blocked" : "text-trust-limited",
        )}
        aria-hidden
      />
      {flag.label}
    </span>
  );
}
