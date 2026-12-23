import { createApiFileRoute } from "@/lib/api/file-route";

import { registryActivityQuerySchema } from "@/lib/api/contracts";
import { apiJson, createApiHandler, type InferApiQuery } from "@/lib/api/router";
import { safeEntryMovers, type EntryMover } from "@/lib/entry-activity";
import { entryIconUrl } from "@/lib/entry-icon-lib";
import { entryCanonicalUrl, isFirstPartyPackage } from "@/lib/registry-trending-entry-lib";
import { siteConfig } from "@/lib/site";

import type { Entry } from "@/types/registry";

export const GET = createApiHandler("registry.activity", async ({ query }) => {
  const { days, limit, category } = query as InferApiQuery<typeof registryActivityQuerySchema>;
  const { ENTRIES: entries } = await import("@/data/entries");
  // HeyClaude's own packages are left out, as on the trending board.
  const listed = new Map<string, Entry>();
  for (const entry of entries) {
    if (category && entry.category !== category) continue;
    if (isFirstPartyPackage(entry)) continue;
    listed.set(`${entry.category}:${entry.slug}`, entry);
  }

  const { available, movers } = await safeEntryMovers(days, limit, (key) => listed.has(key));
  const present = (items: EntryMover[]) =>
    items.map(({ entryKey, ...mover }) => {
      const entry = listed.get(entryKey) as Entry;
      const iconUrl = entryIconUrl(entry);
      return {
        category: entry.category,
        slug: entry.slug,
        title: entry.title,
        canonicalUrl: entryCanonicalUrl(entry),
        iconUrl: iconUrl && new URL(iconUrl, siteConfig.url).href,
        ...mover,
      };
    });

  return apiJson(
    {
      schemaVersion: 1,
      kind: "registry-activity",
      category: category || "all",
      windowDays: movers.windowDays,
      available,
      popular: present(movers.popular),
      rising: present(movers.rising),
      falling: present(movers.falling),
    },
    { headers: { "cache-control": "public, max-age=300, stale-while-revalidate=900" } },
  );
});

export const Route = createApiFileRoute("/api/registry/activity")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
