import { afterEach, describe, expect, it, vi } from "vitest";
import {
  openAsDocument,
  readCategoryPage,
  readEntryPage,
  readEntryCards,
} from "@/lib/directory-navigation";

afterEach(() => vi.unstubAllGlobals());

function serve(response: Response) {
  const request = vi.fn(async () => response.clone());
  vi.stubGlobal("fetch", request);
  return request;
}

describe("public directory navigation", () => {
  const hub = {
    total: 1,
    stats: [],
    highlights: [],
    itemList: {},
    top: [{ category: "mcp" }],
  };
  const entry = {
    category: "mcp",
    slug: "example",
    title: "Test",
    description: "Test server",
    body: "## Installation",
    bodyHtml: "stale",
    sections: [{ markdown: "**Hello**", html: "stale" }, { html: "old" }],
  };
  function serveEntry(data: unknown, context = { cardAttribution: {} }) {
    const request = vi.fn(async (path: string) =>
      Response.json(path.startsWith("/data/entry-context/") ? context : data),
    );
    vi.stubGlobal("fetch", request);
    return request;
  }

  it("loads a page that needs the registry as a document, in a browser only", () => {
    const open = () => {
      try {
        openAsDocument({ href: "/tags/mcp?a=1#others" });
      } catch (thrown) {
        return thrown as { options: unknown };
      }
    };
    expect(open()).toBeUndefined();

    vi.stubGlobal("window", {});
    // A hash would make the browser scroll in the page that is there.
    expect(open()!.options).toMatchObject({
      href: "/tags/mcp?a=1",
      reloadDocument: true,
      replace: true,
    });
  });

  it("uses only recognized categories and valid slugs", async () => {
    const request = serve(Response.json(hub));
    expect(await readCategoryPage("other")).toBeNull();
    expect(await readEntryPage("other", "example")).toBeNull();
    expect(await readEntryPage("mcp", "two/parts")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("loads the public category file and rejects another category's cards", async () => {
    const request = serve(Response.json(hub));
    expect(await readCategoryPage("mcp")).toEqual(hub);
    expect(request).toHaveBeenCalledWith("/data/category-hubs/mcp.json", {
      redirect: "manual",
    });
    expect(await readCategoryPage("skills")).toBeNull();
  });

  it("loads both published files and rebuilds sanitized HTML from the source", async () => {
    const request = serveEntry({ entry });
    const result = await readEntryPage("mcp", "example");
    expect(result?.entry.bodyHtml).toContain("<h2>Installation</h2>");
    expect(result?.entry.sections?.[0].html).toContain(
      "<strong>Hello</strong>",
    );
    expect(result?.entry.sections?.[1].html).toBeUndefined();
    expect(result?.cards).toEqual({});
    expect(request).toHaveBeenCalledWith("/data/entries/mcp/example.json", {
      redirect: "manual",
    });
    expect(request).toHaveBeenCalledWith(
      "/data/entry-context/mcp/example.json",
      { redirect: "manual" },
    );
    expect(await readEntryPage("mcp", "other")).toBeNull();
    serveEntry({ entry: { ...entry, body: undefined, sections: undefined } });
    expect(
      (await readEntryPage("mcp", "example"))?.entry.bodyHtml,
    ).toBeUndefined();
    serveEntry({ entry }, { cardAttribution: { "mcp/absent-fixture": {} } });
    expect(await readEntryPage("mcp", "example")).toBeNull();
  });

  it("reads just the requested cards in order, discards HTML and preserves attribution", async () => {
    const request = vi.fn(async (path: string) => {
      if (path.startsWith("/data/entry-context/"))
        return Response.json({
          cardAttribution: { "mcp/example": { submitter: "test" } },
        });
      return Response.json({
        entry: {
          ...entry,
          slug: path.endsWith("other.json") ? "other" : "example",
          documentationUrl: "https://example.com/docs",
        },
        trustSignals: { sourceStatus: "available" },
      });
    });
    vi.stubGlobal("fetch", request);
    expect(await readEntryCards(["mcp/../bad"])).toBeNull();
    expect(await readEntryCards(["mcp/.."])).toBeNull();
    expect(await readEntryCards(["unknown/test"])).toBeNull();
    expect(request).not.toHaveBeenCalled();
    const cards = await readEntryCards(["mcp/other", "mcp/example"]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(cards?.map((card) => card.slug)).toEqual(["other", "example"]);
    expect(cards?.[0].bodyHtml).toBeUndefined();
    expect(cards?.[1].sections).toBeUndefined();
    // As in a list, whose records have no trust signals.
    expect(cards?.[0].source).toBe("external");
    expect(await readEntryCards(["mcp/example", "mcp/missing"])).toBeNull();
    expect(await readEntryCards(["skills/example"])).toBeNull();
    const page = await readEntryPage("mcp", "other");
    expect(page?.cards["mcp/example"]).toMatchObject({
      entry: { slug: "example" },
      attribution: { submitter: "test" },
    });
    serve(Response.json({}));
    expect(await readEntryCards(["mcp/example"])).toBeNull();
  });

  it("falls back on older, incomplete and unavailable responses", async () => {
    for (const response of [
      Response.json({}),
      Response.json({ cardAttribution: {} }),
      new Response(null, { status: 302 }),
      new Response("not found", { status: 404 }),
      new Response("html", { headers: { "content-type": "text/html" } }),
      new Response("invalid", {
        headers: { "content-type": "application/json" },
      }),
    ]) {
      serve(response);
      expect(await readEntryPage("mcp", "example")).toBeNull();
      expect(await readCategoryPage("mcp")).toBeNull();
    }
  });
});
