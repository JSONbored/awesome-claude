import { getCloudflareBinding } from "@/lib/cloudflare-env.server";

type AssetsBinding = { fetch: (request: Request) => Promise<Response> };

/**
 * The registry API answers that take no query are prerendered to static assets (scripts/prerender-static.mjs), so the
 * assets answer them without the Worker. A request they did not answer (a trailing slash, say) still reaches the
 * route; serving the prerendered file from the ASSETS binding costs about a millisecond, where rebuilding the answer
 * costs 50-80 ms of CPU (over Workers Free's 10 ms). Null when there is no prerendered file (development, the
 * prerender itself): the route then builds the answer as before.
 */
export async function prerenderedAnswer(
  request: Request,
  pathname: string,
  contentType: string,
): Promise<Response | null> {
  const assets = getCloudflareBinding<AssetsBinding>("ASSETS");
  if (!assets || typeof assets.fetch !== "function") return null;
  try {
    const response = await assets.fetch(
      new Request(new URL(pathname, request.url), { headers: request.headers }),
    );
    if (response.status !== 200 && response.status !== 304) {
      await response.body?.cancel();
      return null;
    }
    const headers = new Headers(response.headers);
    headers.set("content-type", contentType);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return null;
  }
}
