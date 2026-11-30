import { createFileRoute } from "@tanstack/react-router";
import { ogQueryCardResponse } from "@/lib/og-query-response";

/**
 * Generic OG image generator (query params) for hub/list pages that aren't a single entry.
 * Lives on the crawlable /og namespace (NOT /api/og, which robots disallows) so social
 * scrapers and Google can fetch the card. Returns PNG so scrapers that don't rasterize
 * SVG og:images still render the card. Pages now name the keyed /og/p/<key>.png form
 * (prerendered to a static file); this path keeps the URLs already shared working.
 */
export const Route = createFileRoute("/og/")({
  server: {
    handlers: {
      GET: async ({ request }) => ogQueryCardResponse(request),
    },
  },
});
