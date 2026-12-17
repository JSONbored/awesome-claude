import { categoryIcon } from "@/components/category-glyph";
import { EntryBrandMark } from "@/components/entry-brand-mark";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/**
 * A square mark for a row or card: the entry's icon, or its category glyph.
 * Rows whose entry is no longer listed get a neutral glyph.
 */
export function EntryTileMark({ entry, className }: { entry?: Entry; className?: string }) {
  if (entry) {
    return (
      <EntryBrandMark entry={entry} size="md" className={cn("size-9 rounded-lg", className)} />
    );
  }
  const Glyph = categoryIcon(undefined);
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-ink-muted",
        className,
      )}
    >
      <Glyph className="size-5" />
    </span>
  );
}
