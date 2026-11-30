import { beforeEach, describe, expect, it, vi } from "vitest";

// A registry API request the static assets did not answer is served the prerendered file from the ASSETS binding
// (about 1 ms) instead of rebuilding the answer (50-80 ms; Workers Free allow 10 ms).
const binding = vi.hoisted(() => ({ assets: undefined as unknown }));

vi.mock("@/lib/cloudflare-env.server", () => ({
  getCloudflareBinding: (name: string) =>
    name === "ASSETS" ? binding.assets : undefined,
}));

import { prerenderedAnswer } from "@/lib/prerendered-answer.server";

const TYPE = "application/json; charset=utf-8";

beforeEach(() => {
  binding.assets = undefined;
});

describe("prerenderedAnswer", () => {
  it("serves the prerendered file with the answer's type, passing conditional headers", async () => {
    const fetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe("/api/registry/manifest");
      expect(request.headers.get("if-none-match")).toBe('"abc"');
      return new Response('{"ok":true}', {
        status: 200,
        headers: { etag: '"def"' },
      });
    });
    binding.assets = { fetch };
    const response = await prerenderedAnswer(
      new Request("https://heyclau.de/api/registry/manifest/", {
        headers: { "if-none-match": '"abc"' },
      }),
      "/api/registry/manifest",
      TYPE,
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toBe(TYPE);
    expect(response?.headers.get("etag")).toBe('"def"');
    expect(await response?.text()).toBe('{"ok":true}');
  });

  it("passes a 304 through", async () => {
    binding.assets = { fetch: async () => new Response(null, { status: 304 }) };
    const response = await prerenderedAnswer(
      new Request("https://heyclau.de/api/registry/feed"),
      "/api/registry/feed",
      TYPE,
    );
    expect(response?.status).toBe(304);
  });

  it("leaves the route to build the answer when there is no file or no binding", async () => {
    const request = new Request("https://heyclau.de/api/registry/categories");
    expect(
      await prerenderedAnswer(request, "/api/registry/categories", TYPE),
    ).toBeNull();
    binding.assets = {
      fetch: async () => new Response("missing", { status: 404 }),
    };
    expect(
      await prerenderedAnswer(request, "/api/registry/categories", TYPE),
    ).toBeNull();
    binding.assets = {
      fetch: async () => {
        throw new Error("assets unavailable");
      },
    };
    expect(
      await prerenderedAnswer(request, "/api/registry/categories", TYPE),
    ).toBeNull();
  });
});
