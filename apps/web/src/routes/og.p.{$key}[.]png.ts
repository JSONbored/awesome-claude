import { createFileRoute } from "@tanstack/react-router";
import { ogQueryCardResponse } from "@/lib/og-query-response";

/**
 * The keyed OG card path `ogImageUrl` names: /og/p/<key>.png?title=…. The prerender ships every card a built page
 * names as a static file at this path, so Workers serve it without invoking the Worker; a card no build shipped
 * reaches this route, which renders it from the query like `/og?…`.
 */
export const Route = createFileRoute("/og/p/{$key}.png")({
  server: {
    handlers: {
      GET: async ({ request }) => ogQueryCardResponse(request),
    },
  },
});
