import { describe, expect, it } from "vitest";

import { NOT_FOUND_PAGE_PATH } from "../apps/web/scripts/prerender-static.mjs";

import { CATEGORIES } from "@/types/registry";
import { getEntryRedirectTarget } from "@/lib/entry-redirects";
import {
  categoryNotFoundHtml,
  NOT_FOUND_CATEGORY,
  pageRouteShortcut,
  type PageRouteData,
} from "@/lib/page-route-shortcut";
import type { MatchableRoute, RouteMatcher } from "@/lib/server-route-dispatch";

// The two page routes every unknown path falls into answer without a render (Workers Free allow 10 ms of CPU a
// request): /$category with no such category gets its not-found page, /$category/$slug its loader's 301.

const categoryRoute = { id: "/$category", options: {} } as MatchableRoute;
const legacyRoute = { id: "/$category/$slug", options: {} } as MatchableRoute;
const tagRoute = { id: "/tags/$tag", options: {} } as MatchableRoute;

// Matches the way the app's route tree does for the paths below.
const router: RouteMatcher = {
  getMatchedRoutes: (pathname) => {
    const parts = pathname.split("/").filter(Boolean);
    if (parts[0] === "tags" && parts.length === 2)
      return [[tagRoute], { tag: parts[1]! }, tagRoute];
    if (parts.length === 1)
      return [[categoryRoute], { category: parts[0]! }, categoryRoute];
    if (parts.length === 2) {
      return [
        [legacyRoute],
        { category: parts[0]!, slug: parts[1]! },
        legacyRoute,
      ];
    }
    return [[], {}, undefined];
  },
};

const ids = new Set<string>(CATEGORIES.map((category) => category.id));
const entries = new Map([
  ["mcp/github-mcp-server", { category: "mcp", slug: "github-mcp-server" }],
]);
const data: PageRouteData = {
  isCategory: (id) => ids.has(id),
  redirectTarget: getEntryRedirectTarget,
  entry: (category, slug) => entries.get(`${category}/${slug}`),
};

const SERVER_FN_BASE = "/_serverFn/";

const shortcut = (path: string, method = "GET") =>
  pageRouteShortcut(
    router,
    new Request(`https://heyclau.de${path}`, { method }),
    data,
    SERVER_FN_BASE,
  );

describe("pageRouteShortcut", () => {
  it("answers an unknown one-segment path with the category not-found page", () => {
    for (const path of [
      "/auth.json",
      "/backup.zip",
      "/heyclaude-not-found-page",
      "/Mcp",
      "/auth.json?x=1",
    ]) {
      expect(shortcut(path), path).toEqual({
        kind: "not-found",
        category: path.slice(1).split("?")[0],
      });
    }
    expect(shortcut("/auth.json", "HEAD")).toEqual({
      kind: "not-found",
      category: "auth.json",
    });
  });

  it("leaves a real category to its page", () => {
    for (const { id } of CATEGORIES) expect(shortcut(`/${id}`), id).toBeNull();
  });

  it("gives the legacy route's 301: the entry, a consolidated entry's survivor, else /browse", () => {
    expect(shortcut("/mcp/github-mcp-server")).toEqual({
      kind: "redirect",
      location: "/entry/mcp/github-mcp-server",
    });
    expect(shortcut("/mcp/github-mcp-server?ref=x")).toEqual({
      kind: "redirect",
      location: "/entry/mcp/github-mcp-server",
    });
    expect(shortcut("/skills/mintlify-documentation-automation")).toEqual({
      kind: "redirect",
      location: "/entry/commands/mintlify-docs",
    });
    for (const path of [
      "/foo/bar",
      "/logs/production.log",
      "/MCP/github-mcp-server",
    ]) {
      expect(shortcut(path), path).toEqual({
        kind: "redirect",
        location: "/browse",
      });
    }
  });

  it("leaves TanStack every request it does not mirror", () => {
    for (const [path, method] of [
      ["/auth.json", "POST"],
      ["/auth.json/", "GET"],
      ["/foo/bar/", "GET"],
      ["/tags/not-a-tag", "GET"],
      ["/a/b/c", "GET"],
      ["/a%20b/c", "GET"],
      ["//auth.json", "GET"],
      // A server function call, which TanStack answers before routing: it matches /$category/$slug.
      [
        "/_serverFn/03287bffa6a47d2f15459c845485e643ec4d91ea060b9e0041f6170e47213f61",
        "GET",
      ],
      ["/_serverFn/abc?payload=%7B%7D", "GET"],
    ] as const) {
      expect(shortcut(path, method), `${method} ${path}`).toBeNull();
    }
    const rewritten: RouteMatcher = { ...router, rewrite: {} };
    expect(
      pageRouteShortcut(
        rewritten,
        new Request("https://heyclau.de/auth.json"),
        data,
        SERVER_FN_BASE,
      ),
    ).toBeNull();
    const broken: PageRouteData = {
      ...data,
      entry: () => {
        throw new Error("boom");
      },
    };
    expect(
      pageRouteShortcut(
        router,
        new Request("https://heyclau.de/foo/bar"),
        broken,
        SERVER_FN_BASE,
      ),
    ).toBeNull();
  });
});

describe("categoryNotFoundHtml", () => {
  // The shape of 404.html's dehydrated matches (TanStack writes a match id's slashes as #).
  const template = (id: string) =>
    `<html><body><h1>Category not found</h1><script>$R[10]=[$R[11]={i:"__root__#",s:"success"},` +
    `$R[12]={i:"#$category#${id}",s:"notFound",e:$R[13]={isNotFound:!0,routeId:"/$category"}}]</script></body></html>`;

  it("is made from the page the prerender renders for an unknown category", () => {
    expect(NOT_FOUND_PAGE_PATH).toBe(`/${NOT_FOUND_CATEGORY}`);
  });

  it("names the requested category in the route's match id, as the render does", () => {
    expect(
      categoryNotFoundHtml(template(NOT_FOUND_CATEGORY), "auth.json"),
    ).toBe(template("auth.json"));
  });

  it("gives null when the file does not name the placeholder exactly once, in the match id", () => {
    expect(categoryNotFoundHtml(template("other"), "auth.json")).toBeNull();
    expect(
      categoryNotFoundHtml(
        `<link href="/${NOT_FOUND_CATEGORY}">${template(NOT_FOUND_CATEGORY)}`,
        "auth.json",
      ),
    ).toBeNull();
    expect(
      categoryNotFoundHtml(
        `${template(NOT_FOUND_CATEGORY)}<p>${NOT_FOUND_CATEGORY}</p>`,
        "auth.json",
      ),
    ).toBeNull();
    expect(
      categoryNotFoundHtml(template(NOT_FOUND_CATEGORY), 'a"b'),
    ).toBeNull();
  });
});
