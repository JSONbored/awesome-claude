import { afterEach, describe, expect, it, vi } from "vitest";
import { readCategoryPage, readEntryPage } from "@/lib/directory-navigation";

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
