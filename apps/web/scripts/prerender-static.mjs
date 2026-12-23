// Renders every page whose HTML depends only on the build's content through the built Worker itself (wrangler dev
// in workerd, started by the web-deploy workflow), and writes each into dist/client so Workers static assets serve it
// without invoking the Worker: no CPU, no request count, free on every plan. The Worker keeps the API, MCP and the
// pages below that read live data at render time.
//
// Usage: pnpm exec tsx scripts/prerender-static.mjs <origin>[,<origin>...] <dist/client>
// Several origins (one `wrangler dev` per core) share the queue: workerd renders one request at a time.
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const [originList, clientDir, outArg] = process.argv.slice(2);
// Where pages are written: the client dir itself, or a separate directory a sharded CI job uploads on its own.
const outDir = outArg ?? clientDir;
// PRERENDER_SHARD=i/N renders every Nth sitemap page from i, so N runners share one crawl.
const [shardIndex, shardCount] = (process.env.PRERENDER_SHARD ?? "0/1").split("/").map(Number);
const origins = (originList ?? "").split(",").filter(Boolean);
const origin = origins[0];

// Paths that stay on the Worker: endpoints, and pages whose HTML depends on live data with no client-side read of
// it. Under `wrangler dev --local` the bindings are empty simulations, so a prerender would freeze wrong data.
//   /api, /u, /search, /og, /badge: endpoints (the MCP server is /api/mcp), analytics; OG images and badges are
//     written below, from the pages that name them. (/mcp is the MCP servers category page: build content.)
//   /jobs/<slug>: one D1 job listing each. /brief/<n>, /brief/approve: one D1 issue each, and a signed flow.
//   /feeds/trending.xml: ranks entries by live vote and intent signals from D1.
// Prerendered although they read D1, because the browser reads it again: /jobs fetches /api/jobs on mount, and
// /brief calls its published-issues server function on mount. The form pages (/claim, /submit, /tools/submit,
// /subscriptions, /jobs/post) render the same HTML for every request. On Workers Free (10 ms of CPU a request) a
// server-rendered page is answered 503 whenever its render runs over.
const DYNAMIC = [
  "/api",
  "/u",
  "/search",
  "/og",
  "/badge",
  "/feeds/trending.xml",
  "/sitemap-live.xml",
];
const DYNAMIC_PATTERNS = [/^\/jobs\/(?!post$)[^/]+/, /^\/brief\/.+/];
// The build renders cards from registry data or a page's keyed query. The Worker serves the resulting PNGs.
const SITE_ORIGIN = process.env.PRERENDER_SITE_ORIGIN ?? "https://heyclau.de";
// Reject incomplete PNGs before writing the release.
export function isSocialCard(body) {
  return (
    body.length > 45 &&
    body.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    body.toString("ascii", 12, 16) === "IHDR" &&
    body.readUInt32BE(16) === 1200 &&
    body.readUInt32BE(20) === 630 &&
    body.subarray(-12).toString("hex") === "0000000049454e44ae426082"
  );
}

const ASSET_PREFIXES = ["/og/", "/badge/"];
// Text routes generated from build content, beside the HTML pages the sitemap lists.
const TEXT_ROUTES = [
  "/sitemap.xml",
  "/robots.txt",
  "/feed.xml",
  "/atom.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/manifest.webmanifest",
  // Discovery documents and the registry API answers that take no query: build content too. Each is written at its
  // own path (public/_headers keeps their JSON and linkset types); the API routes that read a query (search,
  // trending, diff, integrity) stay on the Worker.
  "/.well-known/mcp.json",
  "/.well-known/api-catalog",
  "/.well-known/mcp/server-card.json",
  "/api/registry/manifest",
  "/api/registry/categories",
  "/api/registry/feed",
];
// 404.html is rendered from this path: an unknown category, so it is /$category's not-found page, and
// src/lib/page-route-shortcut.ts names this segment when it answers another unknown category with the file.
export const NOT_FOUND_PAGE_PATH = "/heyclaude-not-found-page";
const FLOOR = 500; // far fewer pages than the registry holds means the crawl failed, not that the site shrank
const PER_ORIGIN = 2; // in flight per workerd: one renders while the next request is parsed

export const dynamic = (path) =>
  DYNAMIC.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)) ||
  DYNAMIC_PATTERNS.some((pattern) => pattern.test(path));

function fileFor(path, html) {
  if (path === "/") return "index.html";
  const clean = decodeURIComponent(path).replace(/^\/+/, "").replace(/\/+$/, "");
  if (clean.split("/").some((part) => part === ".." || part === "." || part === "")) return null;
  // /a/b is served from a/b.html: Workers' default html_handling ("auto-trailing-slash") answers /a/b from it with
  // no redirect, where a/b/index.html would redirect /a/b to /a/b/.
  return html ? `${clean}.html` : clean;
}

// A named asset is written at its decoded path, never with an .html suffix: /og/mcp/x is served from og/mcp/x
// (public/_headers gives /og/* its image/png type and /api/registry/* its JSON type), /og/p/<key>.png and
// /badge/mcp/x.svg from their own names.
function assetFileFor(pathname) {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, "");
  if (clean.split("/").some((part) => part === ".." || part === "." || part === "")) return null;
  return clean;
}

const ENTITIES = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
};

/**
 * What a rendered page names that is build content too: its same-origin /og/ social cards, and for an entry page its
 * README badge and its registry API answer.
 */
export function pageAssetRefs(path, html, siteOrigin = SITE_ORIGIN) {
  const refs = new Set();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/g)) {
    if (!/(?:property|name)="(?:og:image|twitter:image)"/.test(tag)) continue;
    const content = tag.match(/\bcontent="([^"]*)"/)?.[1];
    if (!content) continue;
    let url;
    try {
      url = new URL(
        content.replace(/&(?:amp|quot|#39|#x27|lt|gt);/g, (m) => ENTITIES[m]),
        siteOrigin,
      );
    } catch {
      continue;
    }
    if (url.origin !== siteOrigin) continue;
    if (ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      refs.add(`${url.pathname}${url.search}`);
    }
  }
  const entry = path.match(/^\/entry\/([^/]+)\/([^/]+)$/);
  if (entry) {
    refs.add(`/badge/${entry[1]}/${entry[2]}.svg`);
    // The entry's registry API answer (its /llms text stays on the Worker: a file cannot also be a directory).
    refs.add(`/api/registry/entries/${entry[1]}/${entry[2]}`);
  }
  return refs;
}

// Pages a rendered page links to that the sitemap leaves out: the thin /tags/<tag> pages (about 1,480 of 2,363 tags,
// linked only from their entries) and any other page only a link reaches. Without them those pages were rendered on
// the Worker per request and answered 503 at the Workers Free CPU limit. Same-origin page paths alone: no query or
// fragment (stripped), no file name, nothing dynamic and no asset namespace.
const LINK_SKIP_PREFIXES = ["/assets/", "/data/", "/og/", "/badge/", "/cdn-cgi/", "/_"];

export function pageLinks(html, siteOrigin = SITE_ORIGIN) {
  const links = new Set();
  for (const [, raw] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    let url;
    try {
      url = new URL(
        raw.replace(/&(?:amp|quot|#39|#x27|lt|gt);/g, (m) => ENTITIES[m]),
        siteOrigin,
      );
    } catch {
      continue;
    }
    if (url.origin !== siteOrigin) continue;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path.includes("//") || /\.[a-z0-9]+$/i.test(path)) continue;
    if (LINK_SKIP_PREFIXES.some((prefix) => path.startsWith(prefix)) || dynamic(path)) continue;
    links.add(path);
  }
  return links;
}

// A bound on the linked pages one shard renders beyond its sitemap pages, far above the ~1,500 the registry links
// today: a link explosion (a page linking query-free variants of itself) stops here instead of filling the 20,000
// static files Workers Free allow.
const MAX_LINKED = 6000;

// Server functions that take no input and answer from the build's content alone. A route loader calls one when the
// browser navigates to its page (the home page's loadHomeData, on every click of the logo), and on the Worker the
// home data took over 2 s of CPU and answered 503 at the Workers Free limit. Each is written at its own
// /_serverFn/<id> path, the GET with no payload the browser sends; public/_headers gives the file the type and the
// serialization marker the client reads it by, and the prerender refuses an answer that carries others.
export const STATIC_SERVER_FNS = [
  "loadHomeData",
  "loadToolsData",
  "loadAgentSkillsReport",
  "loadAiAgentsReport",
  "loadBestIndex",
  "loadCatalog",
  "loadClaudeCodeHooksReport",
  "loadClaudeToolingReport",
  "loadCompared",
  "loadContributorIndex",
  "loadEcosystem",
  "loadMcpSecurityReport",
  "loadMcpServersReport",
  "loadPlatformIndex",
  "loadPlatformMatrix",
  "loadQuality",
  "loadReviewCoverage",
  "loadStarters",
  "loadTagIndex",
  "loadTrending",
];
const SERVER_FN_BASE = "/_serverFn/";
export const SERVER_FN_HEADERS = { "content-type": "application/json", "x-tss-serialized": "true" };

/**
 * The ids TanStack Start gave the named server functions, read from the built server's createServerRpc metadata
 * ({ id, name, filename }). A name the build no longer has is missing from the map, which the caller refuses.
 */
export function serverFnIdsIn(source, ids = new Map()) {
  for (const match of source.matchAll(
    /\{\s*id:\s*["']([0-9a-f]{16,})["'],\s*name:\s*["'](\w+)["'],\s*filename:/g,
  )) {
    ids.set(match[2], match[1]);
  }
  return ids;
}

async function serverFnIds(serverDir) {
  const ids = new Map();
  for (const entry of await readdir(serverDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.m?js$/.test(entry.name)) continue;
    serverFnIdsIn(await readFile(join(entry.parentPath ?? entry.path, entry.name), "utf8"), ids);
  }
  return ids;
}

// The /for/<platform>/<category> paths: each platform /for links times each registry category.
async function platformCategoryPaths(base) {
  const hub = await (await fetch(new URL("/for", base))).text();
  const platforms = new Set(
    [...hub.matchAll(/href="\/for\/([a-z0-9-]+)"/g)].map(([, platform]) => platform),
  );
  const { entries } = await (await fetch(new URL("/api/registry/categories", base))).json();
  const categories = entries.map((entry) => entry.category).filter((id) => /^[a-z0-9-]+$/.test(id));
  if (!platforms.size || !categories.length) {
    throw new Error(
      `prerender: ${platforms.size} platforms on /for and ${categories.length} registry categories`,
    );
  }
  return [...platforms].flatMap((platform) =>
    categories.map((category) => `/for/${platform}/${category}`),
  );
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  if (!origin || !clientDir) {
    console.error("usage: prerender-static.mjs <origin> <client-dir>");
    process.exit(2);
  }
  const sitemap = await (await fetch(new URL("/sitemap.xml", origin))).text();
  const paths = new Set(["/"]);
  for (const match of sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    try {
      const url = new URL(match[1]);
      if (!url.search && !url.hash) paths.add(url.pathname);
    } catch {
      // a malformed <loc> is skipped; the floor below catches a sitemap that yields nothing
    }
  }
  const pages = [...paths]
    .filter((path) => !dynamic(path))
    .sort()
    .filter((_, index) => index % shardCount === shardIndex);
  const isText = (path) => /\.(xml|txt|json)$/.test(path);
  const counts = { written: 0, kept: 0, skipped: 0, failed: 0 };
  const assetCounts = { written: 0, kept: 0, skipped: 0, failed: 0 };
  const failures = [];
  const assetRefs = new Set();

  // The API rate limits key on cf-connecting-ip, and their local simulation would answer most of a
  // shard's requests 429 from one address. Each such request gets its own (production sets this header itself; a
  // client cannot).
  let clientIndex = 0;
  function clientIp() {
    clientIndex += 1;
    return `10.${shardIndex % 256}.${(clientIndex >> 8) & 255}.${clientIndex & 255}`;
  }

  const linked = new Set();

  async function render(path, expectHtml, base, mayBeMissing = false) {
    const response = await fetch(new URL(path, base), {
      redirect: "manual",
      headers: { "cf-connecting-ip": clientIp() },
    });
    const type = response.headers.get("content-type") ?? "";
    const html = type.includes("text/html");
    if (mayBeMissing && response.status === 404) {
      counts.skipped += 1;
      await response.body?.cancel();
      return;
    }
    if (response.status !== 200 || (expectHtml && !html)) {
      counts.failed += 1;
      failures.push(`${response.status} ${path}`);
      await response.body?.cancel();
      return;
    }
    const relative = fileFor(path, html);
    if (!relative) {
      counts.skipped += 1;
      return;
    }
    const file = join(outDir, relative);
    if (await exists(join(clientDir, relative))) {
      counts.kept += 1; // the client build already ships this path; never overwrite it
      await response.body?.cancel();
      return;
    }
    const body = Buffer.from(await response.arrayBuffer());
    // A page that rendered the local origin into itself (a link or canonical built from the request) would ship
    // http://127.0.0.1 to every visitor: it stays on the Worker instead.
    if (origins.some((each) => body.includes(new URL(each).host))) {
      counts.failed += 1;
      failures.push(`origin-bound ${path}`);
      return;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    counts.written += 1;
    if (html) {
      const text = body.toString("utf8");
      for (const ref of pageAssetRefs(path, text)) assetRefs.add(ref);
      for (const link of pageLinks(text)) linked.add(link);
    }
    return true;
  }

  const { renderStaticCard } = await import("./prerender-card.ts");
  async function renderAsset(ref, base) {
    const url = new URL(ref, base);
    const relative = assetFileFor(url.pathname);
    if (!relative) {
      if (url.pathname.startsWith("/og/")) throw new Error("Invalid card filename");
      assetCounts.skipped += 1;
      return;
    }
    const existing = join(clientDir, relative);
    if (await exists(existing)) {
      if (url.pathname.startsWith("/og/") && !isSocialCard(await readFile(existing))) {
        throw new Error("Invalid existing social card");
      }
      assetCounts.kept += 1;
      return;
    }
    if (url.pathname.startsWith("/og/")) {
      const body = await renderStaticCard(url, clientDir);
      if (!isSocialCard(body)) throw new Error("Missing or incomplete social card");
      const file = join(outDir, relative);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      assetCounts.written += 1;
      return;
    }
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "cf-connecting-ip": clientIp() },
    });
    const type = response.headers.get("content-type") ?? "";
    const expected = url.pathname.startsWith("/api/") ? "application/json" : "image/";
    if (response.status !== 200 || !type.startsWith(expected)) {
      assetCounts.failed += 1;
      failures.push(`${response.status} ${ref}`);
      await response.body?.cancel();
      return;
    }
    const body = Buffer.from(await response.arrayBuffer());
    const file = join(outDir, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    assetCounts.written += 1;
  }

  const queue = [
    ...pages.map((path) => [path, !isText(path)]),
    ...(shardIndex === 0 ? TEXT_ROUTES.filter((path) => !paths.has(path)) : []).map((path) => [
      path,
      false,
    ]),
  ];
  // Each workerd renders one request at a time, so the queue is shared across origins, a few in flight on each; a
  // request that fails to connect is tried once more on the next origin before it counts as a failure.
  const workers = origins.flatMap((base, index) =>
    Array.from({ length: PER_ORIGIN }, () => ({
      base,
      next: origins[(index + 1) % origins.length],
    })),
  );
  async function drain(items, run, tally) {
    await Promise.all(
      workers.map(async ({ base, next }) => {
        while (items.length) {
          const item = items.shift();
          try {
            await run(item, base);
          } catch {
            try {
              await run(item, next);
            } catch (error) {
              tally.failed += 1;
              failures.push(`error ${Array.isArray(item) ? item[0] : item}: ${error.message}`);
            }
          }
        }
      }),
    );
  }
  await drain(queue, ([path, expectHtml], base) => render(path, expectHtml, base), counts);
  // Then the pages those link to that no shard's sitemap share names. Shards discover from their own pages, so a page
  // several shards link to may be rendered by more than one; the assemble step keeps the first copy of a file.
  // The crawl runs to a fixed point: a page only another linked page names (/for/zed/tools, linked from /for/zed) was
  // rendered on the Worker per request, and that one answered 503 at the Workers Free CPU limit. MAX_LINKED bounds
  // the whole crawl.
  const sitemapPaths = new Set([...paths].map((path) => path.replace(/\/+$/, "") || "/"));
  const queued = new Set(sitemapPaths);
  let linkedQueued = 0;
  let rounds = 0;
  const linkedCounts = { written: 0, kept: 0, failed: 0, skipped: 0 };
  const sitemapCounts = { ...counts };
  for (;;) {
    const next = [...linked]
      .filter((path) => !queued.has(path))
      .sort()
      .slice(0, MAX_LINKED - linkedQueued);
    if (!next.length) break;
    for (const path of next) queued.add(path);
    linkedQueued += next.length;
    rounds += 1;
    await drain(
      next.map((path) => [path, true]),
      ([path, expectHtml], base) => render(path, expectHtml, base),
      counts,
    );
  }
  for (const key of Object.keys(linkedCounts)) linkedCounts[key] = counts[key] - sitemapCounts[key];
  console.log(
    `prerender: ${linked.size} linked pages found, ${linkedQueued} outside the sitemap in ${rounds} rounds, ${JSON.stringify(linkedCounts)}`,
  );

  // Every /for/<platform>/<category> page, whether or not a page links it: crawlers request them by pattern
  // (/for/zed/tools and /for/aider/tools, which no page links, rendered on the Worker for over 2 s of CPU and answered
  // 503 at the Workers Free limit on 2026-12-01). The platforms are the ones /for links, the categories the registry's;
  // a pair with no entries is the route's 404, which stays on the Worker. Shards split the pairs.
  // The pairs are split by their place in the full list, which every shard reads alike, before a shard drops the ones
  // it already rendered: split after, each shard's own crawl moves the indices and a pair can fall to no shard.
  const combos = (await platformCategoryPaths(origin))
    .filter((_, index) => index % shardCount === shardIndex)
    .filter((path) => !queued.has(path));
  const comboCounts = { ...counts };
  const comboWritten = [];
  await drain(
    combos.map((path) => [path, true]),
    async ([path, expectHtml], base) => {
      if (await render(path, expectHtml, base, true)) comboWritten.push(path);
    },
    counts,
  );
  console.log(
    `prerender: ${combos.length} platform-category pages tried, ${counts.written - comboCounts.written} written, ${counts.skipped - comboCounts.skipped} with no entries: ${comboWritten.sort().join(" ")}`,
  );
  // Keep the Worker busy serving badges and JSON while Node renders PNGs.
  const cards = [...assetRefs].filter((ref) => ref.startsWith("/og/")).sort();
  const other = [...assetRefs].filter((ref) => !ref.startsWith("/og/")).sort();
  const cardCounts = { failed: 0 };
  await Promise.all([
    drain(cards, renderAsset, cardCounts),
    drain(other, renderAsset, assetCounts),
  ]);
  if (cardCounts.failed) {
    throw new Error(`${cardCounts.failed} social cards failed: ${failures.slice(0, 5).join("\n")}`);
  }

  // The not-found page, for the scanner probes src/server.ts answers from the static assets (/404).
  if (shardIndex === 0 && !(await exists(join(clientDir, "404.html")))) {
    const response = await fetch(new URL(NOT_FOUND_PAGE_PATH, origin), {
      redirect: "manual",
    });
    const body = Buffer.from(await response.arrayBuffer());
    if (
      response.status === 404 &&
      (response.headers.get("content-type") ?? "").includes("text/html")
    ) {
      await writeFile(join(outDir, "404.html"), body);
      console.log("prerender: wrote 404.html");
    } else {
      console.log(`prerender: no 404.html (the not-found probe answered ${response.status})`);
    }
  }

  if (shardIndex === 0) {
    // Serve category navigation data from the same build as the prerendered pages,
    // without searching the entire registry inside a production Worker request.
    const response = await fetch(new URL("/api/registry/categories", origin));
    if (!response.ok) throw new Error(`category list answered ${response.status}`);
    const { entries } = await response.json();
    for (const { category } of entries) {
      if (!/^[a-z0-9-]+$/.test(category)) throw new Error(`invalid category: ${category}`);
      const path = `/data/category-hubs/${category}.json`;
      const countsBefore = counts.failed;
      await render(path, false, origin);
      if (counts.failed !== countsBefore)
        throw new Error(`category hub was not generated: ${path}`);
    }
  }

  if (shardIndex === 0) {
    const ids = await serverFnIds(join(dirname(clientDir), "server"));
    for (const name of STATIC_SERVER_FNS) {
      const id = ids.get(name);
      if (!id) {
        console.error(`prerender: the built server has no server function named ${name}`);
        process.exit(1);
      }
      const path = `${SERVER_FN_BASE}${id}`;
      const response = await fetch(new URL(path, origin), {
        headers: { "x-tsr-serverFn": "true", accept: "application/json" },
      });
      const body = Buffer.from(await response.arrayBuffer());
      const wrong = Object.entries(SERVER_FN_HEADERS).filter(
        ([header, value]) => response.headers.get(header) !== value,
      );
      if (response.status !== 200 || wrong.length || response.headers.has("set-cookie")) {
        console.error(
          `prerender: ${name} (${path}) answered ${response.status} with ${wrong.map(([h]) => `${h}: ${response.headers.get(h)}`).join(", ") || "a cookie"}`,
        );
        process.exit(1);
      }
      if (origins.some((each) => body.includes(new URL(each).host))) {
        console.error(`prerender: ${name} (${path}) carries the prerender's own origin`);
        process.exit(1);
      }
      const file = join(outDir, path.slice(1));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      console.log(`prerender: wrote ${name} at ${path} (${body.length} bytes)`);
    }
  }

  console.log(`prerender: ${pages.length} sitemap pages, ${JSON.stringify(counts)}`);
  console.log(`prerender: ${assetRefs.size} assets named, ${JSON.stringify(assetCounts)}`);
  for (const line of failures.slice(0, 40)) console.log(`  not prerendered: ${line}`);
  if (shardIndex === 0 && !(await exists(join(outDir, "index.html")))) {
    console.error("prerender: the home page was not written");
    process.exit(1);
  }
  if (assetRefs.size && assetCounts.written + assetCounts.kept === 0) {
    console.error(`prerender: ${assetRefs.size} assets named and none written`);
    process.exit(1);
  }
  if (counts.written + counts.kept < FLOOR / shardCount) {
    console.error(
      `prerender: only ${counts.written + counts.kept} pages, under the floor of ${FLOOR}`,
    );
    process.exit(1);
  }
}

// Run as a script; a test imports pageAssetRefs without starting a crawl.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
