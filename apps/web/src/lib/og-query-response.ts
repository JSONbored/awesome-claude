import { cachedOgCard, keepOgCard } from "@/lib/og-edge-cache.server";
import { ogCardKey } from "@/lib/og-image-lib";
import { maybeOgRateLimitedResponse } from "@/lib/og-rate-limit-lib";
import { resolveOgQueryFields } from "@/lib/og-query-fields-lib";
import { defaultOgCardResponse, ogRendersOnRequest } from "@/lib/og-on-request.server";
import { renderOgPng } from "@/lib/og-render.server";
import { prerenderedAnswer } from "@/lib/prerendered-answer.server";
import { siteConfig } from "@/lib/site";

/**
 * The generic OG card for a query (title, description, eyebrow, accent), shared by `/og?…` and the keyed
 * `/og/p/<key>.png?…` path that `ogImageUrl` names. Rendering is expensive, so the shared og.render rate-limit
 * gate runs first (#5452).
 */
export async function ogQueryCardResponse(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // A query some built page names has its card prerendered at /og/p/<key>.png: the URLs already shared in the
  // /og?… form, whose query the key is computed from, get that file instead of a render (80-200 ms of CPU).
  const prerendered = await prerenderedAnswer(
    request,
    `/og/p/${ogCardKey(url.search.slice(1))}.png`,
    "image/png",
  );
  if (prerendered) return prerendered;
  const cached = await cachedOgCard(request);
  if (cached) return cached;
  if (!ogRendersOnRequest()) return defaultOgCardResponse(request);
  const limited = await maybeOgRateLimitedResponse(request);
  if (limited) return limited;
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
  return keepOgCard(request, new Response(image.body, { status: 200, headers }));
}
