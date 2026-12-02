import { createApiFileRoute } from "@/lib/api/file-route";

import { createApiHandler } from "@/lib/api/router";
import { getCategorySummaries, getRegistryManifest } from "@/lib/content.server";
import { cachedJsonResponse } from "@/lib/http-cache";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

const JSON_TYPE = "application/json; charset=utf-8";

export const GET = createApiHandler("registry.categories", async ({ request }) => {
  const prerendered = await prerenderedAnswer(request, "/api/registry/categories", JSON_TYPE);
  if (prerendered) return prerendered;
  const [manifest, categories] = await Promise.all([getRegistryManifest(), getCategorySummaries()]);

  return cachedJsonResponse(request, {
    schemaVersion: 1,
    generatedAt: manifest.generatedAt,
    count: categories.length,
    entries: categories,
  });
});

export const Route = createApiFileRoute("/api/registry/categories")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
