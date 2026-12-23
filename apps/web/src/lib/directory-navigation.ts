import { redirect } from "@tanstack/react-router";
import { parseEntryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";
import type { EntryPageContext } from "@/data/entry-page-context";
import type { buildCategoryHubData } from "@/lib/category-hub-data.server";
import { categoryHubArtifactPath, isCategoryHub } from "@/lib/category-hub-paths";
import { isSafeContentPathPart, normalizeEntryDetailPayload } from "@/lib/content-artifact-lib";

/**
 * For the loader of a page that needs the registry. The build has written that page as a
 * file, which is a fraction of the registry, so a click to it loads the file as a document.
 */
export function openAsDocument({ href }: { href: string }) {
  if (typeof window === "undefined") return;
  // The address bar has this address already. With a hash the browser would only scroll.
  throw redirect({ href: href.split("#")[0], reloadDocument: true, replace: true });
}

type CategoryPage = Awaited<ReturnType<typeof buildCategoryHubData>>;
// Read only the same-origin, build-generated documents. Hosting can serve an
// HTML error page or an older artifact during rollout. Let the original route
// loader handle these cases.
async function readPage<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path, { redirect: "manual" });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json"))
      return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function readCategoryPage(category: string) {
  if (!isCategoryHub(category)) return null;
  const data = await readPage<CategoryPage>(categoryHubArtifactPath(category));
  if (
    !data ||
    !Array.isArray(data.top) ||
    !Array.isArray(data.stats) ||
    !Array.isArray(data.highlights) ||
    !data.itemList ||
    !Number.isInteger(data.total) ||
    !data.top.every((entry) => entry?.category === category)
  )
    return null;
  return data;
}

// Resolve only the cards used by this page. Preserve editorial order and
// fall back as a unit if a deploy is missing a card or serves stale data.
export async function readEntryCards(refs: string[]): Promise<Entry[] | null> {
  const identities = refs.map(parseEntryRef);
  if (!identities.every((id) => id && isCategoryHub(id.category) && isSafeContentPathPart(id.slug)))
    return null;
  try {
    const { buildEntry } = await import("@/data/entry-normalize");
    const cards = await Promise.all(
      identities.map(async (id) => {
        if (!id) return null;
        const detail = await readPage<Parameters<typeof normalizeEntryDetailPayload>[0]>(
          `/data/entries/${id.category}/${id.slug}.json`,
        );
        const entry = detail && normalizeEntryDetailPayload(detail);
        if (!entry || entry.category !== id.category || entry.slug !== id.slug || !entry.title)
          return null;
        return buildEntry({ ...entry, bodyHtml: undefined, sections: undefined });
      }),
    );
    return cards.every((card): card is Entry => card !== null) ? cards : null;
  } catch {
    return null;
  }
}

/** More than any list in an address may hold, so that a long one does not start as many requests. */
const MAX_NAMED = 24;

/** Those of the entries `category/slug,category/slug` that are in the directory, in that order. */
export async function readNamedEntries(param: string): Promise<Entry[]> {
  const refs = [...new Set(param.split(",").map((ref) => ref.trim()))].slice(0, MAX_NAMED);
  const found = await Promise.all(refs.map((ref) => readEntryCards([ref])));
  return found.flatMap((entries) => entries ?? []);
}

export async function readEntryPage(category: string, slug: string) {
  if (!isCategoryHub(category) || !isSafeContentPathPart(slug)) return null;
  const ref = `${category}/${slug}.json`;
  const [detail, context] = await Promise.all([
    readPage<Parameters<typeof normalizeEntryDetailPayload>[0]>(`/data/entries/${ref}`),
    readPage<EntryPageContext>(`/data/entry-context/${ref}`),
  ]);
  if (!detail || !context?.cardAttribution) return null;
  const entry = normalizeEntryDetailPayload(detail);
  if (!entry || entry.category !== category || entry.slug !== slug || !entry.title) return null;
  // Never reuse HTML from a listing. Render the source with the same sanitizer
  // as the server, loading it only on a client-side entry navigation.
  try {
    const refs = Object.keys(context.cardAttribution);
    const [{ renderMarkdown }, { buildEntry }, entries] = await Promise.all([
      import("@/lib/detail-assembly"),
      import("@/data/entry-normalize"),
      readEntryCards(refs),
    ]);
    if (!entries) return null;
    const bodyHtml = entry.body ? await renderMarkdown(entry.body) : undefined;
    const sections = await Promise.all(
      (entry.sections ?? []).map(async (section) => ({
        ...section,
        html: section.markdown ? await renderMarkdown(section.markdown) : undefined,
      })),
    );
    return {
      entry: buildEntry({ ...entry, bodyHtml, sections }),
      context,
      cards: Object.fromEntries(
        refs.map((ref, i) => [
          ref,
          { entry: entries[i], attribution: context.cardAttribution[ref] },
        ]),
      ),
    };
  } catch {
    return null;
  }
}
