import { createApiFileRoute } from "@/lib/api/file-route";

import { apiError, createApiHandler, type InferApiParams } from "@/lib/api/router";
import { entryParamsSchema } from "@/lib/api/contracts";
import { getEntry, isSafeContentPathPart } from "@/lib/content.server";
import { cachedJsonResponse } from "@/lib/http-cache";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

const JSON_TYPE = "application/json; charset=utf-8";

export const GET = createApiHandler("registry.entry", async ({ request, params, requestId }) => {
  const { category, slug } = params as InferApiParams<typeof entryParamsSchema>;
  if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
    return apiError("not_found", 404, { requestId });
  }

  const prerendered = await prerenderedAnswer(
    request,
    `/api/registry/entries/${category}/${slug}`,
    JSON_TYPE,
  );
  if (prerendered) return prerendered;

  const entry = await getEntry(category, slug);
  if (!entry) {
    return apiError("not_found", 404, { requestId });
  }

  return cachedJsonResponse(request, {
    schemaVersion: 1,
    key: `${category}:${slug}`,
    entry,
  });
});

export const Route = createApiFileRoute("/api/registry/entries/$category/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
