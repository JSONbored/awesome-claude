import { createApiFileRoute } from "@/lib/api/file-route";

import { createApiHandler } from "@/lib/api/router";
import { getRegistryManifest } from "@/lib/content.server";
import { cachedJsonResponse } from "@/lib/http-cache";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

const JSON_TYPE = "application/json; charset=utf-8";

export const GET = createApiHandler("registry.manifest", async ({ request }) => {
  const prerendered = await prerenderedAnswer(request, "/api/registry/manifest", JSON_TYPE);
  if (prerendered) return prerendered;
  return cachedJsonResponse(request, await getRegistryManifest());
});

export const Route = createApiFileRoute("/api/registry/manifest")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
