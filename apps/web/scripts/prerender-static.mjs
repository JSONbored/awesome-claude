// Renders every page whose HTML depends only on the build's content through the built Worker itself (wrangler dev
// in workerd, started by the web-deploy workflow), and writes each into dist/client so Workers static assets serve it
// without invoking the Worker: no CPU, no request count, free on every plan. The Worker keeps the API, MCP and the
// pages below that read live data at render time.
//
// Usage: node scripts/prerender-static.mjs <origin>[,<origin>...] <dist/client>
// Several origins (one `wrangler dev` per core) share the queue: workerd renders one request at a time.
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const [originList, clientDir, outArg] = process.argv.slice(2);
// Where pages are written: the client dir itself, or a separate directory a sharded CI job uploads on its own.
const outDir = outArg ?? clientDir;
// PRERENDER_SHARD=i/N renders every Nth sitemap page from i, so N runners share one crawl.
const [shardIndex, shardCount] = (process.env.PRERENDER_SHARD ?? "0/1").split("/").map(Number);
const origins = (originList ?? "").split(",").filter(Boolean);
const origin = origins[0];
if (!origin || !clientDir) {
  console.error("usage: prerender-static.mjs <origin> <client-dir>");
  process.exit(2);
}

// Pages that read per-request or live data while rendering (D1 or KV through their server functions), or are flows
// and endpoints rather than pages. Under `wrangler dev --local` their bindings are empty simulations, so a prerender
// would freeze wrong data: they stay on the Worker.
//   /api, /mcp, /u, /search, /og, /badge: endpoints, MCP, analytics, OG images and badges.
//   /jobs: lib/jobs.getJobs reads the job board from D1.
//   /brief: lib/brief-issues.server reads published briefs from D1; /brief/approve is a signed flow.
//   /claim, /submit, /tools/submit, /subscriptions, /jobs/post: forms and account flows.
const DYNAMIC = [
  "/api",
  "/mcp",
  "/u",
  "/search",
  "/og",
  "/badge",
  "/jobs",
  "/brief",
  "/claim",
  "/submit",
  "/tools/submit",
  "/subscriptions",
];
// Text routes generated from build content, beside the HTML pages the sitemap lists.
const TEXT_ROUTES = [
  "/sitemap.xml",
  "/robots.txt",
  "/feed.xml",
  "/atom.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/manifest.webmanifest",
];
const FLOOR = 500; // far fewer pages than the registry holds means the crawl failed, not that the site shrank
const PER_ORIGIN = 2; // in flight per workerd: one renders while the next request is parsed

const dynamic = (path) =>
  DYNAMIC.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

function fileFor(path, html) {
  if (path === "/") return "index.html";
  const clean = decodeURIComponent(path).replace(/^\/+/, "").replace(/\/+$/, "");
  if (clean.split("/").some((part) => part === ".." || part === "." || part === "")) return null;
  // /a/b is served from a/b.html: Workers' default html_handling ("auto-trailing-slash") answers /a/b from it with
  // no redirect, where a/b/index.html would redirect /a/b to /a/b/.
  return html ? `${clean}.html` : clean;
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
  const failures = [];

  async function render(path, expectHtml, base) {
    const response = await fetch(new URL(path, base), { redirect: "manual" });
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
  await Promise.all(
    workers.map(async ({ base, next }) => {
      while (queue.length) {
        const [path, expectHtml] = queue.shift();
        try {
          await render(path, expectHtml, base);
        } catch {
          try {
            await render(path, expectHtml, next);
          } catch (error) {
            counts.failed += 1;
            failures.push(`error ${path}: ${error.message}`);
          }
        }
      }
    }),
  );

  console.log(`prerender: ${pages.length} sitemap pages, ${JSON.stringify(counts)}`);
  for (const line of failures.slice(0, 40)) console.log(`  not prerendered: ${line}`);
  if (shardIndex === 0 && !(await exists(join(outDir, "index.html")))) {
    console.error("prerender: the home page was not written");
    process.exit(1);
  }
  if (counts.written + counts.kept < FLOOR / shardCount) {
    console.error(
      `prerender: only ${counts.written + counts.kept} pages, under the floor of ${FLOOR}`,
    );
    process.exit(1);
  }
}

await main();
