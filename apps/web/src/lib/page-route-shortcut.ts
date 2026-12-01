// Answers for the two page routes every unknown path falls into, given without rendering.
//
// Every page whose HTML depends only on the build's content is a static asset (scripts/prerender-static.mjs), so a
// page path reaching the Worker is mostly one no page answers. With /$category and /$category/$slug in the route tree,
// every one-segment path matches the first and every two-segment path the second: scanners' /auth.json or
// /backup.zip render the category not-found page, /logs/x or /foo/bar render a 301. Rendering either through TanStack
// cost 24-124 ms of CPU warm on 2026-12-01 (Workers Free allow 10 ms a request), and a scanner sends hundreds.
//
// The answers below are the ones those routes' loaders give, read from the same functions:
// - /$category with no such category: its not-found page, which is what the prerendered 404.html is (rendered from
//   /heyclaude-not-found-page, an unknown category);
// - /$category/$slug: a 301 to the surviving entry of a consolidated one, else to the entry's page, else to /browse,
//   the query dropped, as the loader's redirect() does.
// Anything else (another route, a trailing slash, a parameter that would need encoding, a method other than GET and
// HEAD) is left to TanStack.
import { getNormalizedURL } from "@tanstack/react-router/ssr/server";

import type { RouteMatcher } from "./server-route-dispatch";

export type PageRouteShortcut = { kind: "not-found" } | { kind: "redirect"; location: string };

export type EntryRef = { category: string; slug: string };

export type PageRouteData = {
  isCategory: (id: string) => boolean;
  redirectTarget: (category: string, slug: string) => EntryRef | null;
  entry: (category: string, slug: string) => EntryRef | undefined;
};

const CATEGORY_ROUTE = "/$category";
const LEGACY_ENTRY_ROUTE = "/$category/$slug";
// A parameter TanStack would write into a path unchanged (no percent-encoding to mirror).
const PLAIN_PARAM = /^[A-Za-z0-9._~-]+$/;

function entryPath(ref: EntryRef): string | null {
  if (!PLAIN_PARAM.test(ref.category) || !PLAIN_PARAM.test(ref.slug)) return null;
  return `/entry/${ref.category}/${ref.slug}`;
}

/** The answer one of the two routes gives this request without a render, or null to leave it to TanStack. */
export function pageRouteShortcut(
  router: RouteMatcher,
  request: Request,
  data: PageRouteData,
): PageRouteShortcut | null {
  try {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    if (router.rewrite) return null;
    const { url, handledProtocolRelativeURL } = getNormalizedURL(request.url);
    if (handledProtocolRelativeURL) return null;
    const pathname = url.pathname;
    if (pathname.length > 1 && pathname.endsWith("/")) return null;
    const [, params, found] = router.getMatchedRoutes(pathname);
    if (!found || params["**"] !== undefined) return null;
    const segments = pathname.split("/").filter(Boolean);
    if (found.id === CATEGORY_ROUTE && segments.length === 1) {
      const category = params.category;
      if (typeof category !== "string" || data.isCategory(category)) return null;
      return { kind: "not-found" };
    }
    if (found.id === LEGACY_ENTRY_ROUTE && segments.length === 2) {
      const { category, slug } = params;
      if (typeof category !== "string" || typeof slug !== "string") return null;
      if (!PLAIN_PARAM.test(category) || !PLAIN_PARAM.test(slug)) return null;
      const consolidated = data.redirectTarget(category, slug);
      const target = consolidated ?? data.entry(category, slug);
      const location = target ? entryPath(target) : "/browse";
      return location ? { kind: "redirect", location } : null;
    }
    return null;
  } catch {
    return null;
  }
}
