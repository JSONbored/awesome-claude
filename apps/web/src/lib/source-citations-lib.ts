// Pure display helpers for source links, split out of source-citations.tsx so
// they can be unit-tested without React.

import type { Entry } from "@/types/registry";

/**
 * The entry's source link, under its right name. `sourceUrl` falls back to the
 * documentation, which every panel links by itself, and then to the website.
 */
export function sourceLink(
  entry: Pick<Entry, "sourceUrl" | "repoUrl" | "docsUrl" | "websiteUrl">,
): { label: "Source repository" | "Website"; href: string } | undefined {
  const href = entry.sourceUrl || entry.repoUrl;
  if (!href) return undefined;
  if (!entry.repoUrl && href === entry.docsUrl) return undefined;
  const website = !entry.repoUrl && href === entry.websiteUrl;
  return { label: website ? "Website" : "Source repository", href };
}

/**
 * Display host for a citation URL: the URL host with a leading `www.` stripped.
 * Returns the original string unchanged when it is not a parseable URL (so a
 * best-effort hint is still shown), or `undefined` when the input is empty.
 */
export function hostOf(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}
