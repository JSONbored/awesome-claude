import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ogEntryCardFields } from "../src/lib/og-entry-card-lib";
import { categoryAccent, ogCardKey } from "../src/lib/og-image";
import { resolveOgQueryFields } from "../src/lib/og-query-fields-lib";
import { renderCard } from "../src/lib/og-render-png";
import { siteConfig } from "../src/lib/site";

export async function cardOptions(url: URL, clientDir: string) {
  const query = url.search.slice(1);
  if (url.pathname === `/og/p/${ogCardKey(query)}.png` && query) {
    return resolveOgQueryFields(url.searchParams, siteConfig.description);
  }
  const match = /^\/og\/([a-z]+)\/([a-z0-9-]+)$/.exec(url.pathname);
  if (!match) throw new Error("Invalid social card path or mismatched query key");
  const [, category, slug] = match;
  const file = join(clientDir, "data", "entries", category, slug + ".json");
  const { entry } = JSON.parse(await readFile(file, "utf8"));
  if (entry?.slug !== slug || entry?.category !== category) throw new Error("Wrong registry entry");
  const fields = ogEntryCardFields(entry, slug, category);
  return { ...fields, eyebrow: fields.category, accent: categoryAccent(fields.category) };
}

export async function renderStaticCard(url: URL, clientDir: string) {
  return renderCard(await cardOptions(url, clientDir));
}
