import { maybeOgRateLimitedResponse } from "@/lib/og-rate-limit-lib";
import { resolveOgQueryFields } from "@/lib/og-query-fields-lib";
import { renderOgPng } from "@/lib/og-render.server";
import { siteConfig } from "@/lib/site";

/**
 * The generic OG card for a query (title, description, eyebrow, accent), shared by `/og?…` and the keyed
 * `/og/p/<key>.png?…` path that `ogImageUrl` names. Rendering is expensive, so the shared og.render rate-limit
 * gate runs first (#5452).
 */
export async function ogQueryCardResponse(request: Request): Promise<Response> {
  const limited = await maybeOgRateLimitedResponse(request);
  if (limited) return limited;
  const url = new URL(request.url);
  // Defaults live in resolveOgQueryFields: title/eyebrow -> "HeyClaude",
  // description -> subtitle -> the site tagline, all clamped; accent is
  // user-controlled and clamped to a safe hex before it reaches the card.
  const { title, description, eyebrow, accent } = resolveOgQueryFields(
    url.searchParams,
    siteConfig.description,
  );

  const image = await renderOgPng({
    eyebrow,
    title,
    description: description || undefined,
    accent,
  });

  // ImageResponse already sets Content-Type: image/png; add our cache policy.
  const headers = new Headers(image.headers);
  headers.set("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  return new Response(image.body, { status: 200, headers });
}
