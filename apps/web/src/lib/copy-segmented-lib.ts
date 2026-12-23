// Pure resolution of an entry's copy variants (install/config/full), split out
// of the copy-segmented component so the harness-override precedence and the
// top-level fallbacks can be unit-tested without rendering the component.

import type { CopyVariant } from "@/lib/dossier-prefs";

/** Stands for a text that outlineCard() leaves out: whether there is one can still be asked. */
export const LEFT_OUT = "…";

/** The text, unless it was left out. */
export const known = (text?: string) => (text === LEFT_OUT ? undefined : text);

export interface VariantOption {
  id: CopyVariant;
  label: string;
  value?: string;
}

/**
 * Resolve the variants array for an entry, honoring an optional harness variant
 * override and falling back to the entry's top-level fields.
 */
export function variantsForEntry(
  entry: {
    outline?: boolean;
    installCommand?: string;
    configSnippet?: string;
    fullCopy?: string;
    harnessVariants?: Record<
      string,
      { installCommand?: string; configSnippet?: string; fullCopy?: string } | undefined
    >;
  },
  harnessId?: string | null,
): VariantOption[] {
  const hv = harnessId ? entry.harnessVariants?.[harnessId] : undefined;
  // An outline has the command for Claude Code. It must not pass for the one of another app.
  const unread = entry.outline && hv && harnessId !== "claude-code";
  const text = (field: "installCommand" | "configSnippet" | "fullCopy") =>
    unread ? undefined : known(hv?.[field] ?? entry[field]);
  const config = text("configSnippet");
  const full = text("fullCopy");
  return [
    { id: "install", label: "Install", value: text("installCommand") },
    { id: "config", label: "Config", value: config },
    // For another app, the config of a server is all that there is.
    { id: "full", label: "Full", value: full === config ? undefined : full },
  ];
}
