import { siteConfig } from "@/lib/site";

function normalizePath(path: string) {
  if (!path || path === "/") return "/";
  return path.startsWith("/") ? path : `/${path}`;
}

export function absoluteUrl(path: string) {
  const normalized = normalizePath(path);
  return new URL(normalized, siteConfig.url).toString();
}

/**
 * Clamp a meta/OG description to a search-display-safe length (~155 chars; Google
 * truncates around 160). Collapses whitespace and cuts on a word boundary.
 */
export function clampDescription(value: string, max = 155) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  const slice = normalized.slice(0, max - 1);
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`;
}

const clipped = /(?:\.{3}|…)$/;

// The catalog includes older, pre-truncated imports. Remove only recognized
// boilerplate, including fragments of those exact suffixes.
function listingCopy(raw = "") {
  let text = raw.replace(/\s+/g, " ").trim();
  for (const suffix of [
    "HeyClaude adds source links, install steps, compatibility, and metadata.",
    "Discover tools for AI development.",
  ]) {
    const start = text.lastIndexOf(" " + suffix.split(" ")[0] + " ");
    if (start < 0) continue;
    const tail = text.slice(start + 1);
    if (tail === suffix || (clipped.test(tail) && suffix.startsWith(tail.replace(clipped, ""))))
      text = text.slice(0, start).trim();
  }
  return text;
}

export function entrySearchMetadata(entry: {
  title: string;
  description: string;
  cardDescription?: string;
  seoTitle?: string;
  seoDescription?: string;
}) {
  const title = entry.seoTitle && !clipped.test(entry.seoTitle) ? entry.seoTitle : entry.title;
  const preferred = listingCopy(entry.seoDescription) || listingCopy(entry.description);
  // Don't trade an explicit cost or access qualifier for shorter copy.
  const access =
    /\b(?:paid|free|subscription|credits?|read[- ]only|unofficial|deprecated|requires?|billing|trial|beta)\b/gi;
  const qualifiers = preferred.toLowerCase().match(access) ?? [];
  const candidates = [
    preferred,
    listingCopy(entry.description),
    listingCopy(entry.cardDescription),
  ];
  const sentences = candidates.map((s) => s.match(/^(.{74,153}?[.!?])\s/)?.[1] ?? "");
  const complete = [...candidates, ...sentences].find((s) => {
    if (!s || s.length > 155 || clipped.test(s) || (s !== preferred && s.length < 55)) return false;
    const words: string[] = s.toLowerCase().match(access) ?? [];
    return qualifiers.every((term) => words.includes(term));
  });
  return { title, description: complete ?? clampDescription(preferred) };
}
