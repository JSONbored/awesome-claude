import "./lib/error-capture";

import { logAiSignals } from "./lib/ai-signals.server";
import { runWithCloudflareRuntime } from "./lib/cloudflare-env.server";
import { consumeLastCapturedError } from "./lib/error-capture";
import { withEdgeCache } from "./lib/edge-cache";
import { historicalEntryResponse } from "./lib/historical-entry.server";
import { renderErrorPage } from "./lib/error-page";
import { isProbePath } from "./lib/probe-path-lib";
import { applyEdgeCacheHeaders, applySecurityHeaders } from "./lib/security-headers";
import {
  categoryNotFoundHtml,
  pageRouteShortcut,
  type PageRouteData,
} from "./lib/page-route-shortcut";
import { planServerRoute, runServerRoute, type RouteMatcher } from "./lib/server-route-dispatch";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
      (error: unknown) => {
        // A failed import (a request stopped mid-import at its CPU limit, say) is not kept: the next request
        // imports again instead of every later request on this isolate answering 500 at once.
        serverEntryPromise = undefined;
        throw error;
      },
    );
  }
  return serverEntryPromise;
}

// One router per isolate, only to match a path against the route tree (src/lib/server-route-dispatch.ts); requests
// that render still get the router TanStack builds for each of them.
let routeMatcherPromise: Promise<RouteMatcher> | undefined;

function getRouteMatcher(): Promise<RouteMatcher> {
  if (!routeMatcherPromise) {
    routeMatcherPromise = import("./router").then(
      (m) => m.getRouter() as unknown as RouteMatcher,
      (error: unknown) => {
        routeMatcherPromise = undefined;
        throw error;
      },
    );
  }
  return routeMatcherPromise;
}

const SERVER_FN_BASE = process.env.TSS_SERVER_FN_BASE || "/_serverFn/";

// A server route (the API, /u, OG cards, badges, feeds and text files) is answered by its handler directly, without
// TanStack's request pipeline (src/lib/server-route-dispatch.ts). Null leaves the request to TanStack.
async function directServerRoute(request: Request): Promise<Response | null> {
  let router: RouteMatcher;
  try {
    router = await getRouteMatcher();
  } catch {
    return null;
  }
  const plan = planServerRoute(router, request, SERVER_FN_BASE);
  return plan ? runServerRoute(plan, request) : null;
}

// What the /$category and /$category/$slug loaders read, for the answers src/lib/page-route-shortcut.ts gives without
// a render.
let pageRouteDataPromise: Promise<PageRouteData> | undefined;

function getPageRouteData(): Promise<PageRouteData> {
  if (!pageRouteDataPromise) {
    pageRouteDataPromise = Promise.all([
      import("./types/registry"),
      import("./data/search"),
      import("./lib/entry-redirects"),
    ]).then(
      ([{ CATEGORIES }, { getEntry }, { getEntryRedirectTarget }]) => {
        const categoryIds = new Set<string>(CATEGORIES.map((category) => category.id));
        return {
          isCategory: (id) => categoryIds.has(id),
          redirectTarget: getEntryRedirectTarget,
          entry: getEntry,
        };
      },
      (error: unknown) => {
        pageRouteDataPromise = undefined;
        throw error;
      },
    );
  }
  return pageRouteDataPromise;
}

// An unknown one-segment path gets the category not-found page from the static assets, and a two-segment path the
// legacy route's 301, neither rendered (src/lib/page-route-shortcut.ts). Null leaves the request to TanStack.
async function pageShortcutResponse(request: Request, env: unknown): Promise<Response | null> {
  let shortcut;
  try {
    const [router, data] = await Promise.all([getRouteMatcher(), getPageRouteData()]);
    shortcut = pageRouteShortcut(router, request, data, SERVER_FN_BASE);
  } catch {
    return null;
  }
  if (!shortcut) return null;
  if (shortcut.kind === "not-found") return categoryNotFound(request, env, shortcut.category);
  return withSecurityHeaders(
    new Response(null, { status: 301, headers: { location: shortcut.location } }),
    request,
  );
}

// The category not-found page for an unknown category, made from the prerendered 404.html as TanStack would render
// it (src/lib/page-route-shortcut.ts), with the status and type the render has. Null (TanStack renders it) when there
// is no such file to make it from: a dev server, the prerender itself.
async function categoryNotFound(
  request: Request,
  env: unknown,
  category: string,
): Promise<Response | null> {
  const assets = assetsBinding(request, env);
  if (!assets) return null;
  try {
    const page = await assets.fetch(new Request(new URL("/404", request.url)));
    if (!page.ok) {
      await page.body?.cancel();
      return null;
    }
    const html = categoryNotFoundHtml(await page.text(), category);
    if (html === null) return null;
    return withSecurityHeaders(
      new Response(request.method === "HEAD" ? null : html, {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
      request,
    );
  } catch {
    return null;
  }
}

// plugins/warm-ssr.ts hands this service one request object while the Worker starts, so the TanStack server entry,
// the router's module graph (route tree, registry data modules) and the normalized registry are built as startup
// work (Workers allow 1 s of it) instead of inside the first request an isolate serves (Workers Free allow 10 ms of
// CPU a request; the import measured 60-90 ms locally, the registry 10-15 ms). Only that one object is the
// warm-up: no request a client sends can equal it.
const SSR_WARMUP = Symbol.for("heyclaude.ssr-warmup");

function isWarmup(request: Request): boolean {
  return request === (globalThis as Record<symbol, unknown>)[SSR_WARMUP];
}

async function warmServerModules(): Promise<Response> {
  const [, router, registry, pageData] = await Promise.all([
    getServerEntry(),
    getRouteMatcher(),
    import("./data/entries"),
    getPageRouteData(),
    // The MCP server's modules and its first requests, likewise startup work (src/lib/mcp-server-modules.server.ts).
    // The registry-wide artifacts are parsed into the shared cache first (src/lib/registry-bundled-artifacts.server.ts),
    // so the MCP warm-up can also run one search over them.
    import("@/lib/registry-bundled-artifacts.server")
      .then(({ primeBundledRegistryArtifacts }) => primeBundledRegistryArtifacts())
      .catch(() => 0)
      .then(async (primed) => {
        const [{ warmMcpServer }, { createMcpArtifactReaders }] = await Promise.all([
          import("@/lib/mcp-server-modules.server"),
          import("@/lib/mcp-artifact-readers-lib"),
        ]);
        return warmMcpServer(
          primed > 0 ? createMcpArtifactReaders("https://heyclau.de") : undefined,
        );
      })
      .catch(() => 0),
  ]);
  // The normalized registry (lib/lazy-value.ts builds it on first read) is pure CPU over bundled data, so it is
  // built here too: the trending API and feed, badges and entry OG fallbacks read it on their first request.
  void registry.ENTRIES.length;
  // Matching a path runs once here as well, so an isolate's first server-route request does not compile it.
  planServerRoute(
    router,
    new Request("https://heyclau.de/api/mcp", { method: "POST" }),
    SERVER_FN_BASE,
  );
  pageRouteShortcut(
    router,
    new Request("https://heyclau.de/heyclaude-warmup/entry"),
    pageData,
    SERVER_FN_BASE,
  );
  return new Response(null, { status: 204 });
}

// Scanners probe paths no route of the site can serve (lib/probe-path-lib.ts). Rendering the not-found page for each
// costs about 4 ms of CPU locally, over Workers Free's 10 ms a request at times, so these get the prerendered
// not-found page (/404, written by scripts/prerender-static.mjs) from the static assets.
type AssetsBinding = { fetch: (request: Request) => Promise<Response> };

async function probeNotFound(request: Request, env: unknown): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!isProbePath(new URL(request.url).pathname)) return null;
  return staticNotFound(request, env);
}

// The prerendered not-found page with a 404 (plain text when the assets have none: a dev server, the prerender).
function assetsBinding(request: Request, env: unknown): AssetsBinding | undefined {
  // Nitro hands the request on without `env`; the bindings ride on the request (augmentReq).
  const bindings =
    env ?? (request as { runtime?: { cloudflare?: { env?: unknown } } }).runtime?.cloudflare?.env;
  const assets = (bindings as { ASSETS?: AssetsBinding } | null | undefined)?.ASSETS;
  return typeof assets?.fetch === "function" ? assets : undefined;
}

async function staticNotFound(request: Request, env: unknown): Promise<Response> {
  let body: BodyInit | null = "Not found";
  let type = "text/plain; charset=utf-8";
  const assets = assetsBinding(request, env);
  if (assets) {
    try {
      const page = await assets.fetch(new Request(new URL("/404", request.url)));
      if (page.ok) {
        body = page.body;
        type = page.headers.get("content-type") ?? "text/html; charset=utf-8";
      } else {
        await page.body?.cancel();
      }
    } catch {
      // the plain-text answer stands
    }
  }
  return withSecurityHeaders(
    new Response(request.method === "HEAD" ? null : body, {
      status: 404,
      headers: { "content-type": type, "cache-control": "public, max-age=300" },
    }),
    request,
  );
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
function withSecurityHeaders(response: Response, request: Request): Response {
  const headers = applySecurityHeaders(new Headers(response.headers), request);
  applyEdgeCacheHeaders(headers, response.status, request.method);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (isWarmup(request)) return warmServerModules();
    const historical = historicalEntryResponse(request);
    if (historical) return withSecurityHeaders(historical, request);
    const probe = await probeNotFound(request, env);
    if (probe) return probe;
    // Best-effort AI-citation signal tap (crawler hits + AI-referral landings). Synchronous,
    // never throws. Counts go to the site database after the response (lib/ai-visits-lib.ts),
    // and to the AI_SIGNALS Analytics Engine binding when there is one.
    logAiSignals(request, env, ctx);
    const shortcut = await pageShortcutResponse(request, env);
    if (shortcut) return shortcut;
    // What the edge cache policy marks shareable is served from the colo's cache
    // without rendering again (lib/edge-cache.ts).
    return withEdgeCache(request, ctx, () =>
      runWithCloudflareRuntime(request, env, ctx, async () => {
        try {
          const direct = await directServerRoute(request);
          if (direct) {
            return withSecurityHeaders(await normalizeCatastrophicSsrResponse(direct), request);
          }
          const handler = await getServerEntry();
          const response = await handler.fetch(request, env, ctx);
          return withSecurityHeaders(await normalizeCatastrophicSsrResponse(response), request);
        } catch (error) {
          console.error(error);
          return withSecurityHeaders(
            new Response(renderErrorPage(), {
              status: 500,
              headers: { "content-type": "text/html; charset=utf-8" },
            }),
            request,
          );
        }
      }),
    );
  },
};
