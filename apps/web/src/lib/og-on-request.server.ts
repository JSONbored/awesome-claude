import { getCloudflareBinding, getEnvString } from "@/lib/cloudflare-env.server";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

type AssetsBinding = { fetch: (request: Request) => Promise<Response> };

/** The site's default social card, a static file in public/. */
export const DEFAULT_OG_CARD_PATH = "/og-image.png";

/**
 * Whether this Worker may render an OG card for a request. A render is 80 ms to 2 s of CPU, and Workers Free allows
 * 10 ms a request: in production a render either fails the request (exceededCpu) or spends the account's CPU
 * allowance. So production renders nothing. Every card a built page names is prerendered to a static file and never
 * reaches the Worker, and any other card is answered with the default card.
 *
 * Renders happen only where no ASSETS binding is bound (development, tests) or where the build's own prerender asks
 * for them (`wrangler dev --var OG_RENDER_ON_REQUEST:1` in web-deploy.yml), since that is how the static cards are
 * made.
 */
export function ogRendersOnRequest(): boolean {
  if (getEnvString("OG_RENDER_ON_REQUEST") === "1") return true;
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
