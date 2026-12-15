import type { EntryPageContext } from "@/data/entry-page-context";
import type { buildCategoryHubData } from "@/lib/category-hub-data.server";
import { categoryHubArtifactPath, isCategoryHub } from "@/lib/category-hub-paths";
import { isSafeContentPathPart, normalizeEntryDetailPayload } from "@/lib/content-artifact-lib";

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
    const [{ renderMarkdown }, { buildEntry }, { resolveEntryPageCards }] = await Promise.all([
      import("@/lib/detail-assembly"),
      import("@/data/entry-normalize"),
      import("@/data/entry-page-cards"),
    ]);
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
      cards: resolveEntryPageCards(context),
    };
  } catch {
    return null;
  }
}
