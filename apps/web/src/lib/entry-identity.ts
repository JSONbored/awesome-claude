export interface EntryIdentity {
  category: string;
  slug: string;
}

export function entryRef(entry: EntryIdentity) {
  return `${entry.category}/${entry.slug}`;
}

export function entryDomId(entry: EntryIdentity) {
  return `${entry.category}-${entry.slug}`;
}

export function sameEntry(left: EntryIdentity, right: EntryIdentity) {
  return left.category === right.category && left.slug === right.slug;
}

export function parseEntryRef(ref: string): EntryIdentity | null {
  const parts = ref.split("/");
  if (parts.length !== 2) return null;
  const [category, slug] = parts.map((part) => part.trim());
  if (!category || !slug) return null;
  return { category, slug };
}

/** More than any list in an address may hold, so that a long one does not start as many requests. */
const MAX_NAMED = 24;

/** The names in a list `category/slug,category/slug`, each once. */
export function entryNames(param: string) {
  const names = param.split(",").map((ref) => ref.trim());
  return [...new Set(names)].filter(Boolean).slice(0, MAX_NAMED);
}
