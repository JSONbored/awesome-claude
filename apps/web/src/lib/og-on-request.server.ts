import { getCloudflareBinding } from "@/lib/cloudflare-env.server";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

type AssetsBinding = { fetch: (request: Request) => Promise<Response> };

/** The site's default social card, a static file in public/. */
export const DEFAULT_OG_CARD_PATH = "/og-image.png";

// Node renders cards during the build and in Vite development. Deployed Workers
// always serve a static card or the default image, even without an asset binding.
export function ogRendersOnRequest(): boolean {
  if (!import.meta.env.DEV) return false;
  const assets = getCloudflareBinding<AssetsBinding>("ASSETS");
  return !assets || typeof assets.fetch !== "function";
}

/**
 * The default card, served from the static assets for a card no build shipped. It is cached briefly, so a card a
 * later build prerenders replaces it soon. That static file is served before the Worker anyway.
 */
export async function defaultOgCardResponse(request: Request): Promise<Response> {
  const prerendered = await prerenderedAnswer(request, DEFAULT_OG_CARD_PATH, "image/png");
  if (prerendered) {
    const headers = new Headers(prerendered.headers);
    headers.set("Cache-Control", "public, max-age=3600");
    return new Response(prerendered.body, { status: prerendered.status, headers });
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(DEFAULT_OG_CARD_PATH, request.url).toString(),
      "Cache-Control": "public, max-age=3600",
    },
  });
}
