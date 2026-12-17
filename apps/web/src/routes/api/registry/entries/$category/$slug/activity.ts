import { createApiFileRoute } from "@/lib/api/file-route";

import { entryActivityQuerySchema, entryParamsSchema } from "@/lib/api/contracts";
import {
  apiError,
  apiJson,
  createApiHandler,
  type InferApiParams,
  type InferApiQuery,
} from "@/lib/api/router";
import { getEntry, isSafeContentPathPart } from "@/lib/content.server";
import { safeEntryActivity } from "@/lib/entry-activity";

export const GET = createApiHandler(
  "registry.entryActivity",
  async ({ params, query, requestId }) => {
    const { category, slug } = params as InferApiParams<typeof entryParamsSchema>;
    const { days } = query as InferApiQuery<typeof entryActivityQuerySchema>;
    if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
      return apiError("not_found", 404, { requestId });
    }

    const entry = await getEntry(category, slug);
    if (!entry) {
      return apiError("not_found", 404, { requestId });
    }

    const { available, activity } = await safeEntryActivity(`${category}:${slug}`, days);
    return apiJson(
      {
        schemaVersion: 1,
        kind: "registry-entry-activity",
        entry: `${category}/${slug}`,
        available,
        ...activity,
      },
      { headers: { "cache-control": "public, max-age=300, stale-while-revalidate=900" } },
    );
  },
);

export const Route = createApiFileRoute("/api/registry/entries/$category/$slug/activity")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
