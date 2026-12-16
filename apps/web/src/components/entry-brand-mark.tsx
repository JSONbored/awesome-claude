import * as React from "react";
import { brandDisplayName, displayableBrandIconUrl, type BrandIconTarget } from "@/lib/brand-icons";
import { cn } from "@/lib/utils";

const SIZE_CLASS = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  md: "h-10 w-10",
  lg: "h-14 w-14",
} as const;

export function EntryBrandMark({
  entry,
  size = "sm",
  priority = false,
  className,
}: {
  entry: BrandIconTarget;
  size?: keyof typeof SIZE_CLASS;
  priority?: boolean;
  className?: string;
}) {
  const src = displayableBrandIconUrl(entry);
  // Remember which URL failed, so a new entry's icon is tried afresh without a
  // reset effect.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  // A server-rendered <img> can fail before hydration attaches onError, which
  // left a broken-image icon on the card; check its state when it mounts too.
  const checkLoaded = React.useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailedSrc(img.getAttribute("src"));
  }, []);

  if (!src) return null;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background p-0.5 shadow-sm",
        SIZE_CLASS[size],
        className,
      )}
    >
      {failedSrc === src ? (
        <span
          aria-hidden="true"
          className="font-semibold text-ink-muted"
          style={{ fontSize: size === "xs" ? 11 : size === "sm" ? 14 : 18 }}
        >
          {Array.from(brandDisplayName(entry).trim())[0]?.toUpperCase()}
        </span>
      ) : (
        <img
          src={src}
          alt={`${brandDisplayName(entry)} logo`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full object-contain"
          ref={checkLoaded}
          onError={() => setFailedSrc(src)}
        />
      )}
    </span>
  );
}
