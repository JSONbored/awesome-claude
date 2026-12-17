import { createFileRoute } from "@tanstack/react-router";

import { getEntryLlmsText, isSafeContentPathPart } from "@/lib/content.server";
import { cachedTextResponse } from "@/lib/http-cache";

// /<category>/<slug>/llms.txt: one entry as plain text. It is served here, not
// redirected to the API, because robots.txt keeps crawlers out of /api/.
export const Route = createFileRoute("/$category/$slug/llms.txt")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const text =
          isSafeContentPathPart(params.category) && isSafeContentPathPart(params.slug)
            ? await getEntryLlmsText(params.category, params.slug)
            : null;
        if (!text) return new Response("Not found\n", { status: 404 });
        return cachedTextResponse(request, text);
      },
    },
  },
});
