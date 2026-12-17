import { EntryBrandMark } from "@/components/entry-brand-mark";
import { displayableBrandIconUrl } from "@/lib/brand-icons";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/**
 * A square mark for an entry in a list or card: its brand icon when it has
 * one, otherwise its initial, so every row carries a visual anchor.
 */
export function EntryTileMark({
  entry,
  title,
  className,
}: {
  entry?: Entry;
  title: string;
  className?: string;
}) {
  if (entry && displayableBrandIconUrl(entry)) {
    return (
      <EntryBrandMark entry={entry} size="md" className={cn("size-9 rounded-lg", className)} />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 font-display text-sm font-semibold text-ink-muted",
        className,
      )}
    >
      {(Array.from(title.trim())[0] ?? "•").toUpperCase()}
    </span>
  );
}
