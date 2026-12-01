// Server routes answered without TanStack Start's request pipeline.
//
// A server route is a route file with server handlers and no component: the API (the MCP server is /api/mcp), the
// analytics collector under /u, the OG cards and badges, the feeds and text files. TanStack's pipeline builds a router
// for every request (createRouter over the whole route tree), runs the request middleware and only then calls the
// route's handler. Measured on heyclau.de (Workers Free, 10 ms of CPU a request) on 2026-12-01: GET /api/mcp, whose
// handler only answers 405, took 12 ms; POST /u/api/send 10-21 ms; POST /api/mcp 3-39 ms. Server routes were most
// of the Worker's requests.
//
// Here one router per isolate (built while the Worker starts) only matches the path, and the matched handler is
// called the way TanStack calls it (start-server-core's handleServerRoutes): the same method choice, the same params,
// and the answer src/start.ts's error middleware gives a throw. Anything this does not mirror goes to TanStack as
// before: a page route (it has a component), a route or handler with middleware, a server function, a path TanStack
// would redirect before routing (a protocol-relative one) or a router with a rewrite.
import { getNormalizedURL } from "@tanstack/react-router/ssr/server";

import { renderErrorPage } from "./error-page";

type Params = Record<string, string>;
type ParamsParser = (params: Params) => Record<string, unknown>;

export type ServerRouteContext = {
  request: Request;
  params: Params;
  pathname: string;
  context: Record<string, unknown>;
  handlerType: "router";
  next: () => never;
};

type ServerHandler = (ctx: ServerRouteContext) => unknown;

type ServerHandlers = Record<string, unknown>;

export type MatchableRoute = {
  id?: string;
  options: {
    component?: unknown;
    server?: {
      handlers?:
        | ServerHandlers
        | ((opts: {
            createHandlers: (handlers: ServerHandlers) => ServerHandlers;
          }) => ServerHandlers);
      middleware?: readonly unknown[];
    };
    params?: { parse?: ParamsParser };
    parseParams?: ParamsParser;
  };
};

export type RouteMatcher = {
  rewrite?: unknown;
  getMatchedRoutes: (
    pathname: string,
  ) => readonly [readonly MatchableRoute[], Params, MatchableRoute | undefined];
};

export type ServerRoutePlan = {
  handler: ServerHandler;
  params: Params;
  pathname: string;
};

// TanStack's errors for a handler that gives no Response, and for one that calls next() with no component to defer to
// (production messages).
const NO_RESPONSE = "Internal Server Error";

function handlersOf(route: MatchableRoute): ServerHandlers | undefined {
  const handlers = route.options.server?.handlers;
  if (typeof handlers === "function") return handlers({ createHandlers: (d) => d });
  return handlers;
}

function pickHandler(handlers: ServerHandlers, method: string): unknown {
  if (method === "HEAD") return handlers.HEAD ?? handlers.GET ?? handlers.ANY;
  return handlers[method] ?? handlers.ANY;
}

function parsedParams(matched: readonly MatchableRoute[], raw: Params): Params {
  if (!matched.some((route) => route.options.params?.parse ?? route.options.parseParams))
    return raw;
  const params = Object.assign(Object.create(null) as Params, raw);
  for (const route of matched) {
    const parse = route.options.params?.parse ?? route.options.parseParams;
    if (parse) Object.assign(params, parse(params));
  }
  return params;
}

/**
 * The server-route handler TanStack would call for this request, or null when TanStack must answer it. Never throws:
 * a request this cannot read (a malformed URL, a params parser that throws) is left to TanStack too.
 */
export function planServerRoute(
  router: RouteMatcher,
  request: Request,
  serverFnBase: string | undefined,
): ServerRoutePlan | null {
  try {
    if (router.rewrite) return null;
    const { url, handledProtocolRelativeURL } = getNormalizedURL(request.url);
    if (handledProtocolRelativeURL) return null;
    if (serverFnBase && url.pathname.startsWith(serverFnBase)) return null;
    const [matched, rawParams, found] = router.getMatchedRoutes(url.pathname);
    if (!found || rawParams["**"] !== undefined) return null;
    if (found.options.component) return null;
    if (matched.some((route) => route.options.server?.middleware)) return null;
    const handlers = handlersOf(found);
    if (!handlers) return null;
    const handler = pickHandler(handlers, request.method.toUpperCase());
    if (typeof handler !== "function") return null;
    return {
      handler: handler as ServerHandler,
      params: parsedParams(matched, rawParams),
      pathname: url.pathname,
    };
  } catch {
    return null;
  }
}

function errorPage(): Response {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/**
 * Run a planned handler as TanStack would: a throw (other than an error carrying a statusCode, which src/start.ts's
 * middleware rethrows) or a handler that gives no Response answers src/start.ts's error page, and a HEAD answer
 * keeps its status and headers without the body.
 */
export async function runServerRoute(plan: ServerRoutePlan, request: Request): Promise<Response> {
  let response: unknown;
  try {
    response = await plan.handler({
      request,
      params: plan.params,
      pathname: plan.pathname,
      context: Object.create(null) as Record<string, unknown>,
      handlerType: "router",
      next: () => {
        throw new Error(NO_RESPONSE);
      },
    });
    if (!(response instanceof Response)) throw new Error(NO_RESPONSE);
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) throw error;
    console.error(error);
    return errorPage();
  }
  if (request.method.toUpperCase() !== "HEAD" || response.body === null) return response;
  await response.body.cancel().catch(() => undefined);
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
