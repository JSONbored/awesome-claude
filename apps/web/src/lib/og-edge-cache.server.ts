// A rendered OG card kept in the zone's edge cache (the Workers Cache API, part of every plan). A render is 80-200 ms
// of CPU, which Workers Free (10 ms a request) tolerate only now and then, so each distinct card is rendered once per
// colo and every later request for it is answered from the cache without rendering. Cards a built page names are
// static files and never reach here; this covers the rest (older shared links, /api/og callers, entries added since
// the last build). Absent the Cache API (Node, tests) both helpers do nothing.

type EdgeCache = {
  match: (request: Request) => Promise<Response | undefined>;
  put: (request: Request, response: Response) => Promise<void>;
};

function edgeCache(): EdgeCache | null {
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  return cache && typeof cache.match === "function" && typeof cache.put === "function"
    ? cache
    : null;
}

// The URL alone identifies a card: no request header changes the image.
function cacheKey(request: Request) {
  return new Request(new URL(request.url).toString(), { method: "GET" });
}

export async function cachedOgCard(request: Request): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const cache = edgeCache();
  if (!cache) return null;
  try {
    return (await cache.match(cacheKey(request))) ?? null;
  } catch {
    return null;
  }
}

export async function keepOgCard(request: Request, response: Response): Promise<Response> {
  const cache = edgeCache();
  if (!cache || response.status !== 200 || request.method !== "GET") return response;
  try {
    await cache.put(cacheKey(request), response.clone());
  } catch {
    // An uncached card is rendered again next time; the answer is unaffected.
  }
  return response;
}
