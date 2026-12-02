import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assets: undefined as
    | { fetch: (input: Request) => Promise<Response> }
    | undefined,
}));

// The Worker has no build output on disk: every local read fails, as it does there.
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  readFile: async () => {
    throw Object.assign(new Error("ENOENT: no build output in the Worker"), {
      code: "ENOENT",
    });
  },
}));

vi.mock("@/lib/cloudflare-env.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cloudflare-env.server")>()),
  getCloudflareBinding: (name: string) =>
    name === "ASSETS" ? mocks.assets : undefined,
}));

function assetsServing(bodies: Record<string, () => Response>) {
  const requested: string[] = [];
  return {
    requested,
    binding: {
      fetch: async (input: Request) => {
        const path = new URL(input.url).pathname;
        requested.push(path);
        const body = bodies[path];
        return body ? body() : new Response("missing", { status: 404 });
      },
    },
  };
}

describe("content.server JSON artifacts in the Worker", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("parses a registry-wide artifact once per isolate and hands every reader the same value", async () => {
    const assets = assetsServing({
      "/data/search-index.json": () =>
        Response.json({ entries: [{ category: "mcp", slug: "a" }] }),
    });
    mocks.assets = assets.binding;
    const { loadJsonDataFile } = await import("@/lib/content.server");

    const [first, second] = await Promise.all([
      loadJsonDataFile("search-index.json"),
      loadJsonDataFile("search-index.json"),
    ]);
    const third = await loadJsonDataFile("search-index.json");

    expect(assets.requested).toEqual(["/data/search-index.json"]);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it("does not keep a failed load, so the next reader fetches again", async () => {
    let calls = 0;
    const assets = assetsServing({
      "/data/relation-graph.json": () => {
        calls += 1;
        return calls === 1
          ? new Response("unavailable", { status: 503 })
          : Response.json({ edges: [] });
      },
    });
    mocks.assets = assets.binding;
    const { loadJsonDataFile } = await import("@/lib/content.server");

    await expect(loadJsonDataFile("relation-graph.json")).rejects.toThrow(
      /relation-graph\.json/,
    );
    await expect(loadJsonDataFile("relation-graph.json")).resolves.toEqual({
      edges: [],
    });
    expect(assets.requested).toEqual([
      "/data/relation-graph.json",
      "/data/relation-graph.json",
    ]);
  });

  it("reads per-entry artifacts on every call instead of keeping them all", async () => {
    const assets = assetsServing({
      "/data/entries/mcp/a.json": () =>
        Response.json({ entry: { category: "mcp", slug: "a" } }),
    });
    mocks.assets = assets.binding;
    const { isSharedJsonArtifact, loadJsonDataFile } =
      await import("@/lib/content.server");

    await loadJsonDataFile("entries/mcp/a.json");
    await loadJsonDataFile("entries/mcp/a.json");

    expect(isSharedJsonArtifact("entries/mcp/a.json")).toBe(false);
    expect(isSharedJsonArtifact("directory-index.json")).toBe(true);
    expect(assets.requested).toEqual([
      "/data/entries/mcp/a.json",
      "/data/entries/mcp/a.json",
    ]);
  });
});
