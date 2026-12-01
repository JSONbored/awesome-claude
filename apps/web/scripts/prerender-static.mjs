// Renders every page whose HTML depends only on the build's content through the built Worker itself (wrangler dev
// in workerd, started by the web-deploy workflow), and writes each into dist/client so Workers static assets serve it
// without invoking the Worker: no CPU, no request count, free on every plan. The Worker keeps the API, MCP and the
// pages below that read live data at render time.
//
// Usage: node scripts/prerender-static.mjs <origin>[,<origin>...] <dist/client>
// Several origins (one `wrangler dev` per core) share the queue: workerd renders one request at a time.
import { mkdir, stat, writeFile } from "node:fs/promises";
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
const DYNAMIC = ["/api", "/u", "/search", "/og", "/badge", "/feeds/trending.xml"];
const DYNAMIC_PATTERNS = [/^\/jobs\/(?!post$)[^/]+/, /^\/brief\/.+/];
// The images a built page names are build content too: each page's og:image / twitter:image card under /og/ and an
// entry page's README badge are rendered once here and shipped as static files, so the Worker never renders one
// (a Satori + resvg card costs about 80-200 ms of CPU; Workers Free allows 10 ms a request). The workflow runs
// `wrangler dev` with the production origin (--local-upstream), so a page names its images on that origin.
const SITE_ORIGIN = process.env.PRERENDER_SITE_ORIGIN ?? "https://heyclau.de";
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
  "/.well-known/agent-skills/index.json",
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

  // The API and og.render rate limits key on cf-connecting-ip, and their local simulation would answer most of a
  // shard's requests 429 from one address. Each such request gets its own (production sets this header itself; a
  // client cannot).
  let clientIndex = 0;
  function clientIp() {
    clientIndex += 1;
    return `10.${shardIndex % 256}.${(clientIndex >> 8) & 255}.${clientIndex & 255}`;
  }

  const linked = new Set();

  async function render(path, expectHtml, base) {
    const response = await fetch(new URL(path, base), {
      redirect: "manual",
      headers: { "cf-connecting-ip": clientIp() },
    });
    const type = response.headers.get("content-type") ?? "";
    const html = type.includes("text/html");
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
  }

  async function renderAsset(ref, base) {
    const url = new URL(ref, base);
    const relative = assetFileFor(url.pathname);
    if (!relative) {
      assetCounts.skipped += 1;
      return;
    }
    if (await exists(join(clientDir, relative))) {
      assetCounts.kept += 1;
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
    const file = join(outDir, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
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
  const sitemapPaths = new Set([...paths].map((path) => path.replace(/\/+$/, "") || "/"));
  const linkedQueue = [...linked]
    .filter((path) => !sitemapPaths.has(path))
    .sort()
    .slice(0, MAX_LINKED)
    .map((path) => [path, true]);
  const linkedQueued = linkedQueue.length; // drain() empties the queue
  const linkedCounts = { written: 0, kept: 0, failed: 0, skipped: 0 };
  const sitemapCounts = { ...counts };
  await drain(linkedQueue, ([path, expectHtml], base) => render(path, expectHtml, base), counts);
  for (const key of Object.keys(linkedCounts)) linkedCounts[key] = counts[key] - sitemapCounts[key];
  console.log(
    `prerender: ${linked.size} linked pages found, ${linkedQueued} outside the sitemap, ${JSON.stringify(linkedCounts)}`,
  );
  // The pages are written, so every image they name is known; a card several pages share is rendered once.
  await drain([...assetRefs].sort(), renderAsset, assetCounts);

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

  console.log(`prerender: ${pages.length} sitemap pages, ${JSON.stringify(counts)}`);
  console.log(`prerender: ${assetRefs.size} assets named, ${JSON.stringify(assetCounts)}`);
  for (const line of failures.slice(0, 40)) console.log(`  not prerendered: ${line}`);
  if (shardIndex === 0 && !(await exists(join(outDir, "index.html")))) {
    console.error("prerender: the home page was not written");
    process.exit(1);
  }
  // An image that failed stays on the Worker's fallback route, but a shard whose pages named images and shipped
  // none of them means the image phase itself broke.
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
