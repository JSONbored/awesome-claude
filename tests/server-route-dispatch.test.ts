import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  planServerRoute,
  runServerRoute,
  type MatchableRoute,
  type RouteMatcher,
} from "@/lib/server-route-dispatch";

import { repoRoot } from "./helpers/registry-fixtures";

// Server routes are answered by their handlers without TanStack's request pipeline (Workers Free allow 10 ms of CPU a
// request). The plan must pick exactly the handler TanStack's handleServerRoutes would, and give TanStack every
// request it cannot mirror.

const SERVER_FN_BASE = "/_serverFn/";

type Table = Record<
  string,
  {
    route: MatchableRoute;
    params?: Record<string, string>;
    parents?: MatchableRoute[];
  }
>;

function matcher(
  table: Table,
  extra: Partial<RouteMatcher> = {},
): RouteMatcher {
  const root: MatchableRoute = { options: {} };
  return {
    getMatchedRoutes: (pathname) => {
      const hit = table[pathname];
      if (!hit) return [[root], {}, undefined];
      return [
        [root, ...(hit.parents ?? []), hit.route],
        hit.params ?? {},
        hit.route,
      ];
    },
    ...extra,
  };
}

const ok = (body: string) => () =>
  new Response(body, { status: 200, headers: { "x-route": body } });

function serverRoute(
  handlers: Record<string, unknown>,
  options: Partial<MatchableRoute["options"]> = {},
) {
  return { options: { server: { handlers }, ...options } } as MatchableRoute;
}

describe("planServerRoute", () => {
  const api = serverRoute({ GET: ok("get"), POST: ok("post") });
  const router = matcher({ "/api/thing": { route: api } });

  it("plans the handler TanStack would call for the request's method", async () => {
    for (const [method, body] of [
      ["GET", "get"],
      ["POST", "post"],
      ["HEAD", "get"],
    ] as const) {
      const request = new Request("https://heyclau.de/api/thing", { method });
      const plan = planServerRoute(router, request, SERVER_FN_BASE);
      expect(plan, method).not.toBeNull();
      const response = await runServerRoute(plan!, request);
      expect(response.headers.get("x-route"), method).toBe(body);
    }
  });

  it("prefers HEAD, then GET, then ANY for a HEAD request, and ANY for a method with no handler", () => {
    const anyOnly = serverRoute({ ANY: ok("any") });
    const headToo = serverRoute({ HEAD: ok("head"), GET: ok("get") });
    const r = matcher({ "/a": { route: anyOnly }, "/h": { route: headToo } });
    expect(
      planServerRoute(
        r,
        new Request("https://x.test/a", { method: "PUT" }),
        SERVER_FN_BASE,
      ),
    ).not.toBeNull();
    expect(
      planServerRoute(
        r,
        new Request("https://x.test/a", { method: "HEAD" }),
        SERVER_FN_BASE,
      ),
    ).not.toBeNull();
    const plan = planServerRoute(
      r,
      new Request("https://x.test/h", { method: "HEAD" }),
      SERVER_FN_BASE,
    );
    expect(plan?.handler).toBe(
      headToo.options.server!.handlers!["HEAD" as never],
    );
  });

  it("leaves TanStack a method the route does not handle", () => {
    expect(
      planServerRoute(
        router,
        new Request("https://heyclau.de/api/thing", { method: "DELETE" }),
        SERVER_FN_BASE,
      ),
    ).toBeNull();
  });

  it("calls a handlers factory the way TanStack does", () => {
    const factory = serverRoute({});
    factory.options.server!.handlers = ({ createHandlers }) =>
      createHandlers({ GET: ok("made") });
    const r = matcher({ "/f": { route: factory } });
    expect(
      planServerRoute(r, new Request("https://x.test/f"), SERVER_FN_BASE),
    ).not.toBeNull();
  });

  it("leaves TanStack every request it cannot mirror", () => {
    const page = serverRoute({ GET: ok("page") }, { component: () => null });
    const guarded = serverRoute({ GET: ok("guarded") });
    guarded.options.server!.middleware = [{}];
    const parentWithMiddleware = {
      options: { server: { middleware: [{}] } },
    } as MatchableRoute;
    const objectHandler = serverRoute({
      GET: { handler: ok("object"), middleware: [] },
    });
    const r = matcher({
      "/page": { route: page },
      "/guarded": { route: guarded },
      "/child": { route: api, parents: [parentWithMiddleware] },
      "/object": { route: objectHandler },
      "/splat": { route: api, params: { "**": "rest" } },
      "/_serverFn/abc": { route: api },
    });
    for (const pathname of [
      "/page",
      "/guarded",
      "/child",
      "/object",
      "/splat",
      "/_serverFn/abc",
      "/unknown",
    ]) {
      expect(
        planServerRoute(
          r,
          new Request(`https://x.test${pathname}`),
          SERVER_FN_BASE,
        ),
        pathname,
      ).toBeNull();
    }
    // TanStack answers a protocol-relative path with a 308 before routing.
    expect(
      planServerRoute(r, new Request("https://x.test//page"), SERVER_FN_BASE),
    ).toBeNull();
    // A router with a rewrite would match a rewritten path.
    expect(
      planServerRoute(
        matcher({ "/api/thing": { route: api } }, { rewrite: {} }),
        new Request("https://x.test/api/thing"),
        SERVER_FN_BASE,
      ),
    ).toBeNull();
    // A matcher that throws leaves the request to TanStack too.
    const broken: RouteMatcher = {
      getMatchedRoutes: () => {
        throw new Error("boom");
      },
    };
    expect(
      planServerRoute(
        broken,
        new Request("https://x.test/api/thing"),
        SERVER_FN_BASE,
      ),
    ).toBeNull();
  });

  it("matches the path TanStack routes: decoded, with the query left out", () => {
    const seen: string[] = [];
    const r: RouteMatcher = {
      getMatchedRoutes: (pathname) => {
        seen.push(pathname);
        return [[], {}, undefined];
      },
    };
    planServerRoute(
      r,
      new Request("https://x.test/api/brand-assets/icon/a%20b.com?x=1"),
      SERVER_FN_BASE,
    );
    expect(seen).toEqual(["/api/brand-assets/icon/a%20b.com"]);
  });

  it("hands the handler the route's params, parsed by every matched route's parser", async () => {
    const handler = vi.fn(({ params }: { params: Record<string, unknown> }) =>
      Response.json(params),
    );
    const parent = {
      options: {
        params: {
          parse: (p: Record<string, string>) => ({
            kind: p.kind.toUpperCase(),
          }),
        },
      },
    };
    const route = serverRoute({ GET: handler });
    const r = matcher({
      "/api/x/y": {
        route,
        params: { kind: "x", slug: "y" },
        parents: [parent as MatchableRoute],
      },
    });
    const request = new Request("https://x.test/api/x/y");
    const plan = planServerRoute(r, request, SERVER_FN_BASE)!;
    const response = await runServerRoute(plan, request);
    expect(await response.json()).toEqual({ kind: "X", slug: "y" });
    expect(handler.mock.calls[0]![0]).toMatchObject({
      request,
      pathname: "/api/x/y",
    });
  });
});

describe("runServerRoute", () => {
  async function run(handler: unknown, method = "GET") {
    const r = matcher({ "/r": { route: serverRoute({ [method]: handler }) } });
    const request = new Request("https://x.test/r", { method });
    return runServerRoute(
      planServerRoute(r, request, SERVER_FN_BASE)!,
      request,
    );
  }

  it("answers src/start.ts's error page when a handler throws or gives no Response", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    for (const handler of [
      () => {
        throw new Error("boom");
      },
      () => {
        // TanStack's notFound() thrown from a server handler (routes/feeds.$slug.ts) carries no statusCode.
        throw { isNotFound: true };
      },
      () => "not a response",
      ({ next }: { next: () => never }) => next(),
    ]) {
      const response = await run(handler);
      expect(response.status).toBe(500);
      expect(response.headers.get("content-type")).toBe(
        "text/html; charset=utf-8",
      );
      expect(await response.text()).toContain("This page didn't load");
    }
    error.mockRestore();
  });

  it("rethrows an error that carries a statusCode, as src/start.ts's middleware does", async () => {
    const thrown = Object.assign(new Error("teapot"), { statusCode: 418 });
    await expect(
      run(() => {
        throw thrown;
      }),
    ).rejects.toBe(thrown);
  });

  it("keeps a HEAD answer's status and headers without its body", async () => {
    const response = await run(
      () => new Response("body", { status: 203, headers: { "x-kept": "1" } }),
      "HEAD",
    );
    expect(response.status).toBe(203);
    expect(response.headers.get("x-kept")).toBe("1");
    expect(response.body).toBeNull();
  });

  it("returns the handler's own Response otherwise", async () => {
    const own = new Response("{}", { status: 201 });
    expect(await run(() => own)).toBe(own);
  });
});

describe("the app's server routes", () => {
  // Every route file whose route has server handlers is a server route this answers directly: none has a component
  // (that would make it a page that may defer to the router) or middleware (which this does not run). A route that
  // gains either is still answered correctly, by TanStack, but this test says the fast path stopped covering it.
  it("have server handlers and neither a component nor middleware", () => {
    const routesDir = path.join(repoRoot, "apps/web/src/routes");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name)) files.push(full);
      }
    };
    walk(routesDir);
    const serverRoutes = files.filter((file) =>
      /\bserver:\s*\{/.test(fs.readFileSync(file, "utf8")),
    );
    // The floor: the API, /u, the OG cards and badges, feeds and text files (56 route files on 2026-12-01).
    expect(serverRoutes.length).toBeGreaterThanOrEqual(50);
    for (const file of serverRoutes) {
      const source = fs.readFileSync(file, "utf8");
      const relative = path.relative(repoRoot, file);
      expect(source, relative).not.toMatch(/\bcomponent\s*:/);
      expect(source, relative).not.toMatch(/\bmiddleware\s*:/);
    }
  });
});
