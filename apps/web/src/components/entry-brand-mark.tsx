import * as React from "react";

import { categoryHue, categoryIcon } from "@/components/category-glyph";
import { brandDisplayName, type BrandIconTarget } from "@/lib/brand-icons";
import { entryIconUrl } from "@/lib/entry-icon-lib";
import type { EntryIconTarget } from "@/lib/entry-icon-keys-lib";
import { cn } from "@/lib/utils";

const SIZE_CLASS = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  md: "h-10 w-10",
  lg: "h-14 w-14",
} as const;

const GLYPH_CLASS = {
  xs: "size-3",
  sm: "size-4",
  md: "size-5",
  lg: "size-7",
} as const;

/**
 * The square mark of an entry: its stored icon when it has one, otherwise the
 * glyph of its category, so every card and row carries a mark and none shows a
 * broken image or a stray letter.
 */
export function EntryBrandMark({
  entry,
  src = entryIconUrl(entry),
  size = "sm",
  priority = false,
  className,
}: {
  entry: BrandIconTarget & EntryIconTarget & { category?: string };
  /** The icon's address, where the server has looked it up already. */
  src?: string;
  size?: keyof typeof SIZE_CLASS;
  priority?: boolean;
  className?: string;
}) {
  // Remember which URL failed, so a new entry's icon is tried afresh without a
  // reset effect.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  // A server-rendered <img> can fail before hydration attaches onError; check
  // its state when it mounts too.
  const checkLoaded = React.useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailedSrc(img.getAttribute("src"));
  }, []);

  const showImage = Boolean(src) && failedSrc !== src;
  const Glyph = categoryIcon(entry.category);
  const hue = showImage ? undefined : categoryHue(entry.category);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border",
        showImage
          ? "bg-white p-0.5 shadow-sm"
          : hue === undefined
            ? "bg-surface-2 text-ink-muted"
            : "entry-mark-tint",
        SIZE_CLASS[size],
        className,
      )}
      style={hue === undefined ? undefined : ({ "--mark-hue": hue } as React.CSSProperties)}
    >
      {showImage ? (
        <img
          src={src}
          alt={`${brandDisplayName(entry)} logo`}
          width={96}
          height={96}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full rounded-[3px] object-contain"
          ref={checkLoaded}
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        <Glyph aria-hidden className={GLYPH_CLASS[size]} />
      )}
    </span>
  );
}
