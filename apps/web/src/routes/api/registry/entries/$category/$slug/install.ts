import { forInstallPlatform } from "@heyclaude/mcp/platforms";
import { buildInstallPlan } from "@heyclaude/registry/presentation";

import { createApiFileRoute } from "@/lib/api/file-route";

import { entryInstallQuerySchema, entryParamsSchema } from "@/lib/api/contracts";
import {
  apiError,
  createApiHandler,
  type InferApiParams,
  type InferApiQuery,
} from "@/lib/api/router";
import { getEntry, isSafeContentPathPart } from "@/lib/content.server";
import { cachedJsonResponse } from "@/lib/http-cache";

export const GET = createApiHandler(
  "registry.entryInstall",
  async ({ request, params, query, requestId }) => {
    const { category, slug } = params as InferApiParams<typeof entryParamsSchema>;
    const { client = "claude-code" } = query as InferApiQuery<typeof entryInstallQuerySchema>;
    if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
      return apiError("not_found", 404, { requestId });
    }

    const entry = await getEntry(category, slug);
    if (!entry) {
      return apiError("not_found", 404, { requestId });
    }

    // The plan of a skill or a plugin is its command, unless that serves another client.
    const target = ["skills", "plugins"].includes(category)
      ? forInstallPlatform(entry, client)
      : entry;
    return cachedJsonResponse(request, buildInstallPlan(target, client));
  },
);

export const Route = createApiFileRoute("/api/registry/entries/$category/$slug/install")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
