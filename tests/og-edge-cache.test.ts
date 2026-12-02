import { afterEach, describe, expect, it } from "vitest";

import { cachedOgCard, keepOgCard } from "@/lib/og-edge-cache.server";

function fakeCache() {
  const store = new Map<string, Response>();
  return {
    store,
    default: {
      match: async (request: Request) => store.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        expect(request.method).toBe("GET");
        store.set(request.url, response);
      },
    },
  };
}

const globals = globalThis as { caches?: unknown };
const original = globals.caches;

afterEach(() => {
  globals.caches = original;
});

describe("OG edge cache", () => {
  it("keeps a rendered card by URL and answers the next request for it", async () => {
    const cache = fakeCache();
    globals.caches = cache;
    const request = new Request("https://heyclau.de/og?title=x", {
      headers: { "user-agent": "Twitterbot" },
    });
    expect(await cachedOgCard(request)).toBeNull();
    const rendered = new Response("png-bytes", {
      status: 200,
      headers: { "content-type": "image/png" },
    });
    const returned = await keepOgCard(request, rendered);
    expect(await returned.text()).toBe("png-bytes");
    const hit = await cachedOgCard(
      new Request("https://heyclau.de/og?title=x"),
    );
    expect(await hit?.text()).toBe("png-bytes");
    expect(
      await cachedOgCard(new Request("https://heyclau.de/og?title=y")),
    ).toBeNull();
  });

  it("keeps only a successful GET answer", async () => {
    const cache = fakeCache();
    globals.caches = cache;
    await keepOgCard(
      new Request("https://heyclau.de/og?title=x"),
      new Response("limited", { status: 429 }),
    );
    await keepOgCard(
      new Request("https://heyclau.de/og?title=x", { method: "HEAD" }),
      new Response(null, { status: 200 }),
    );
    expect(cache.store.size).toBe(0);
  });

  it("does nothing where there is no Cache API, and survives a failing one", async () => {
    globals.caches = undefined;
    const request = new Request("https://heyclau.de/og?title=x");
    expect(await cachedOgCard(request)).toBeNull();
    const response = new Response("png", { status: 200 });
    expect(await keepOgCard(request, response)).toBe(response);
    globals.caches = {
      default: {
        match: async () => {
          throw new Error("cache unavailable");
        },
        put: async () => {
          throw new Error("cache unavailable");
        },
      },
    };
    expect(await cachedOgCard(request)).toBeNull();
    expect(await keepOgCard(request, response)).toBe(response);
  });
});
