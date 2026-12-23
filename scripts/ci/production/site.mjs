import { strict as assert } from "node:assert";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import {
  EXAMPLE_QUERIES,
  POPULAR_SEARCHES,
} from "../../../apps/web/src/lib/home-discovery.ts";

const site = "https://heyclau.de";
const retired = await fetch(site + "/entry/mcp/transformer-gg-mcp-server", {
  redirect: "manual",
});
assert.equal(retired.status, 410);
assert.equal(retired.headers.get("x-robots-tag"), "noindex");
assert.match(await retired.text(), /href="\/mcp"/);
const moved = await fetch(site + "/skills/mintlify-documentation-automation", {
  redirect: "manual",
});
assert.equal(moved.status, 301);
assert.equal(
  new URL(moved.headers.get("location"), site).pathname,
  "/entry/commands/mintlify-docs",
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    reducedMotion: "reduce",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const allowedPosts = new Set([
    "/api/votes/query",
    "/api/community-signals/query",
  ]);
  await ctx.route("**/*", (route) => {
    const request = route.request();
    const u = new URL(request.url());
    const read =
      ["GET", "HEAD"].includes(request.method()) ||
      (request.method() === "POST" && allowedPosts.has(u.pathname));
    if (!read || u.origin !== site || u.pathname.startsWith("/u/"))
      return route.abort();
    return route.continue();
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  // Only scripts affect the initial JavaScript budget. Images and background
  // requests can continue while the page is already interactive.
  const inFlight = new Map();
  let lastScriptChange = 0;
  p.on("request", (r) => {
    if (
      r.resourceType() !== "script" &&
      !new URL(r.url()).pathname.endsWith(".js")
    )
      return;
    lastScriptChange = Date.now();
    inFlight.set(r, lastScriptChange);
  });
  function settled(r) {
    if (inFlight.delete(r)) lastScriptChange = Date.now();
  }
  p.on("requestfinished", settled);
  p.on("requestfailed", settled);
  p.on("pageerror", (err) =>
    errors.push(`${new URL(p.url()).pathname}: ${err.message.slice(0, 200)}`),
  );
  async function open(path) {
    assert.equal(new URL(path, site).origin, site);
    const r = await p.goto(new URL(path, site).href, {
      waitUntil: "load",
      timeout: 35000,
    });
    assert.equal(r?.status(), 200, path);
    await p.evaluate(() => document.fonts.ready);
    // Browse and Compare hide their static list until hydration applies the
    // query string (static-search.ts). Assert on the hydrated page, not the
    // brief loading state.
    await p.waitForFunction(
      () => !document.querySelector("[data-static-search]"),
    );
  }
  // Check before interacting with search, which intentionally loads the
  // local catalog. Use resource sizes rather than connection speed.
  async function checkInitialScripts() {
    const start = Date.now();
    while (
      inFlight.size ||
      Date.now() - Math.max(start, lastScriptChange) < 500
    ) {
      if (Date.now() - start > 15000) {
        const open = [...inFlight]
          .map(([r, t]) => `${new URL(r.url()).pathname} (${Date.now() - t}ms)`)
          .join(", ");
        throw new Error(
          `Scripts still loading on ${new URL(p.url()).pathname}: ${open || "continuous requests"}`,
        );
      }
      await delay(50);
    }
    const largeScripts = await p.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter(
          (e) =>
            new URL(e.name).pathname.endsWith(".js") &&
            e.decodedBodySize > 3 * 1024 * 1024,
        )
        .map((e) => new URL(e.name).pathname),
    );
    assert.deepEqual(
      largeScripts,
      [],
      "Oversized initial script on " +
        new URL(p.url()).pathname +
        ": " +
        largeScripts.join(", "),
    );
  }
  async function size(width) {
    await p.setViewportSize({ width, height: 860 });
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
      "Horizontal overflow on " + new URL(p.url()).pathname + " at " + width,
    );
  }
  await open("/");
  const searches = [];
  for (const q of [...EXAMPLE_QUERIES, ...POPULAR_SEARCHES]) {
    const href = await p
      .getByRole("link", { name: q, exact: true })
      .first()
      .getAttribute("href");
    assert.equal(new URL(href, site).pathname, "/browse");
    assert.equal(new URL(href, site).searchParams.get("q"), q);
    searches.push(href);
  }
  await size(375);
  await checkInitialScripts();
  // At phone width the goals are tiles in the opening section, with nothing to open first.
  await p
    .getByRole("link", { name: "Connect data", exact: true })
    .first()
    .waitFor();
  const field = p
    .locator('input[placeholder="Search Claude workflows"]:visible')
    .first();
  await field.fill("postgres mcp");
  await p.getByRole("listbox").first().waitFor();
  await field.fill("react");
  const category = p.getByRole("combobox", {
    name: "Search category",
    exact: true,
  });
  await category.selectOption("rules");
  await p
    .locator('[role="listbox"] a[href^="/entry/rules/"]')
    .first()
    .waitFor();
  assert.equal(await category.locator("option").count(), 12);
  await field.press("Shift+Enter");
  await p.waitForURL(
    (u) =>
      u.pathname === "/browse" &&
      u.searchParams.get("category") === "rules" &&
      u.searchParams.get("q") === "react",
  );
  for (const href of searches) {
    await open(href);
    await p.waitForFunction(
      (q) =>
        document.querySelector('input[aria-label="Search the directory"]')
          ?.value === q,
      new URL(href, site).searchParams.get("q"),
    );
    await p.locator('a[href^="/entry/"]:visible').first().waitFor();
    assert.equal(await p.getByText(/No matches for/).count(), 0);
  }
  console.log("Homepage examples and navigation passed");
  await open("/browse?q=zznomatchdirectory");
  await p
    .getByRole("link", { name: "Submit this resource", exact: true })
    .waitFor();
  await open("/browse?q=postgrse%20mcp");
  await p
    .locator('[aria-label="Trust signal quick filters"]:visible')
    .first()
    .waitFor();
  assert.equal(
    await p
      .locator('[aria-label="Trust signal quick filters"]:visible')
      .count(),
    1,
  );
  await p.getByRole("button", { name: /Try .*postgres mcp/ }).click();
  await p.waitForURL((u) => u.searchParams.get("q") === "postgres mcp");
  await p
    .getByRole("radiogroup", { name: "Filter by category" })
    .getByRole("radio", { name: /MCP servers/i })
    .click();
  await p.waitForURL((u) => u.searchParams.get("category") === "mcp");
  await open("/mcp");
  await checkInitialScripts();
  const hub = p.getByRole("search", { name: "Search MCP Servers" });
  await hub.getByRole("searchbox").fill("postgres");
  await hub.getByRole("searchbox").press("Enter");
  await p.waitForURL(
    (u) =>
      u.pathname === "/browse" &&
      u.searchParams.get("category") === "mcp" &&
      u.searchParams.get("q") === "postgres",
  );
  const postgres = p
    .locator('a[href="/entry/mcp/postgres-mcp-pro"]:visible')
    .first();
  await postgres.click();
  await p.waitForURL((u) => u.pathname === "/entry/mcp/postgres-mcp-pro");
  await p
    .getByRole("heading", { name: "Installation", exact: true })
    .first()
    .waitFor();
  await p.goBack();
  await postgres.waitFor();
  await p.goBack();
  await hub.waitFor();
  console.log("Category search, complete entry and back navigation passed");
  await open("/brief");
  const latest = p.locator('main a[href^="/brief/"]').first();
  await latest.waitFor();
  const headline = await latest.locator("h2").innerText();
  const issue = await latest.getAttribute("href");
  assert.match(issue, /^\/brief\/\d+$/);
  await latest.click();
  await p.waitForURL((u) => u.pathname === issue);
  await p
    .getByRole("heading", { name: headline, exact: true, level: 1 })
    .waitFor();
  await p.getByRole("link", { name: "Get the next issue" }).click();
  await p.locator("#weekly-subscription input[type=email]").waitFor();
  await p
    .getByRole("link", { name: "All Weekly Brief issues", exact: true })
    .click();
  await latest.waitFor();
  console.log("Weekly Brief archive, headline and subscription link passed");
  await open("/entry/mcp/github-mcp-server");
  const summary = await p
    .locator('meta[name="description"]')
    .first()
    .getAttribute("content");
  assert(
    summary &&
      summary.includes("GitHub") &&
      !/Discover tools|HeyClaude adds/.test(summary),
  );
  for (const tag of [
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
  ])
    assert.equal(await p.locator(tag).first().getAttribute("content"), summary);
  const nav = p.getByRole("navigation", { name: "Entry actions" });
  for (const width of [320, 375, 390, 430, 768]) {
    await size(width);
    await nav.waitFor();
    assert(
      await nav
        .getByRole("button")
        .evaluateAll(
          (buttons) =>
            buttons.length >= 2 &&
            buttons.every(
              (b) => b.scrollWidth <= b.clientWidth && b.clientHeight >= 42,
            ),
        ),
    );
  }
  await nav.getByRole("button", { name: "More" }).press("Enter");
  await p.getByRole("menuitem", { name: "Source", exact: true }).waitFor();
  await p.keyboard.press("Escape");
  await size(1440);
  assert(!(await nav.isVisible()));
  const snippets = p.getByRole("radiogroup", { name: "Choose payload view" });
  const config = snippets.getByRole("radio", { name: /^config$/i });
  await config.click();
  await p.waitForFunction(
    () => localStorage.getItem("hc:dossier-copy-pref") === "config",
  );
  await p.reload({ waitUntil: "load" });
  await snippets
    .locator('[role="radio"][aria-checked="true"]')
    .filter({ hasText: /^config$/i })
    .waitFor();
  await snippets.getByRole("radio", { name: /^install$/i }).click();

  await p.getByRole("button", { name: "Share this resource" }).first().click();
  await p.getByText("Preview README badge").click();
  await p.locator("#badge button").first().click();
  assert.match(
    await p.evaluate(() => navigator.clipboard.readText()),
    /heyclau\.de\/badge\/mcp\/github-mcp-server\.svg/,
  );
  console.log("Filters, corrections, responsive actions and badge copy passed");
  // The tray and the drawer of a comparison are loaded with the first choice.
  await open("/browse");
  const choose = p.getByRole("button", { name: "Compare", exact: true });
  await choose.first().click();
  await choose.first().click();
  await p.getByRole("button", { name: "Quick compare" }).click();
  await p.getByRole("dialog").getByText("Comparing 2 resources").waitFor();
  await p.keyboard.press("Escape");
  console.log("Comparison passed");
  await open("/mcp");
  const topics = p.getByRole("navigation", { name: "Compare by task" });
  assert.equal(
    await topics.getByRole("link", { name: "Web search" }).getAttribute("href"),
    "/compare/search-mcp-servers",
  );
  const sponsorship = p.getByRole("link", {
    name: "Explore sponsorship",
    exact: true,
  });
  assert.equal(await sponsorship.getAttribute("href"), "/sponsor");
  await topics.getByRole("link", { name: "Web search" }).click();
  await p.waitForURL((u) => u.pathname === "/compare/search-mcp-servers");
  await p.locator("#comparison-table").waitFor();
  await checkInitialScripts();
  await open("/compare/search-mcp-servers");
  await checkInitialScripts();
  await size(375);
  assert.equal(
    await p.locator('section[aria-labelledby="choice-guide"] article').count(),
    3,
  );
  assert.equal(await p.locator("#comparison-table").count(), 1);
  await size(1440);
  await open("/tools");
  await size(375);
  await checkInitialScripts();
  const toolsField = p.getByRole("searchbox", { name: "Search tools" });
  await toolsField.fill("browser");
  await toolsField.press("Enter");
  await p.waitForURL((u) => u.searchParams.get("q") === "browser");
  await p.locator('a[href^="/entry/tools/"]:visible').first().waitFor();
  await size(1440);
  await open("/sponsor");
  await size(375);
  assert.equal(
    await p
      .getByRole("link", { name: "GitHub Sponsors", exact: true })
      .getAttribute("href"),
    "https://github.com/sponsors/JSONbored",
  );
  await size(1024);
  await size(1440);
  await p.getByRole("link", { name: "Sponsor as a company" }).click();
  await p.waitForURL(
    (u) => u.pathname === "/sponsor" && u.hash === "#media-kit",
  );
  await p.getByText("Preview a placement", { exact: true }).click();
  await p.locator('textarea[name="launch"]').waitFor();
  assert.equal(await p.locator("figure").count(), 4);
  const notes = p.locator('textarea[name="launch"]');
  await notes.fill("Keep existing notes");
  await p.getByLabel("Product name", { exact: true }).fill("Sample product");
  await p.getByLabel("One-line description").fill("Compare release notes.");
  assert.equal(
    await p.locator("figure").filter({ hasText: "Sample product" }).count(),
    4,
  );
  assert.equal(await notes.inputValue(), "Keep existing notes");
  await p.getByRole("button", { name: "Add copy to inquiry" }).click();
  assert.equal(
    await notes.inputValue(),
    "Keep existing notes\n\nSample product — Compare release notes.",
  );
  await p.getByRole("button", { name: "Reset preview" }).click();
  assert.equal(
    await p.locator("figure").filter({ hasText: "Sample product" }).count(),
    0,
  );
  await p.getByText("What your campaign recap includes").click();
  await p
    .getByRole("button", { name: "Copy email", exact: true })
    .first()
    .click();
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "sponsors@heyclau.de",
  );
  // Keep the write blocked even when testing failure and recovery.
  let intercepted = 0;
  let submittedMessage;
  await p.route(site + "/api/listing-leads", (route) => {
    submittedMessage = route.request().postDataJSON().message;
    intercepted++;
    return route.fulfill({ status: 503, json: { ok: false } });
  });
  const inquiry = p.locator("#sponsorship-form");
  await inquiry.locator('[name="contactName"]').fill("Example");
  await inquiry.locator('[name="company"]').fill("Sample product");
  await inquiry.locator('[name="email"]').fill("sample@example.com");
  const website = inquiry.locator('[name="website"]');
  await website.fill("http://example.org");
  const request = inquiry.getByRole("button", {
    name: "Request a sponsorship",
  });
  await request.click();
  await inquiry.getByText(/Use a public HTTPS link/).waitFor();
  assert.equal(intercepted, 0);
  await website.fill("https://example.org");
  await inquiry
    .locator('[name="goal"]')
    .selectOption({ label: "Promote a release" });
  await inquiry
    .locator('[name="timing"]')
    .selectOption({ label: "Within a month" });
  await inquiry.getByRole("button", { name: "Copy email draft" }).click();
  await inquiry.getByText(/Draft copied/).waitFor();
  const draft = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(draft, /Promote a release/);
  assert.match(draft, /Within a month/);
  assert(!draft.includes("sample@example.com"));
  assert.equal(intercepted, 0);
  await request.click();
  await inquiry.getByText(/couldn’t confirm receipt/).waitFor();
  assert.equal(intercepted, 1);
  assert(submittedMessage && draft.includes(submittedMessage));
  assert.match(await notes.inputValue(), /Keep existing notes/);
  assert.equal(
    await inquiry.getByRole("alert").getByRole("link").getAttribute("href"),
    "mailto:sponsors@heyclau.de",
  );
  console.log(
    "Inquiry validation and recovery passed with submission intercepted",
  );
  await open("/submit");
  await size(375);
  const form = p
    .locator("form")
    .filter({ has: p.getByRole("button", { name: /MCP servers/i }) });
  const mcp = form.getByRole("button", { name: /MCP servers/i });
  await mcp.click();
  assert.equal(
    await mcp.getAttribute("aria-pressed"),
    "true",
    "First category selection",
  );
  await form.getByRole("button", { name: "Continue", exact: true }).click();
  await p.locator("#f-name").fill("Directory preview");
  await p.waitForFunction(
    () => document.querySelector("#f-slug")?.value === "directory-preview",
  );
  // Delay the client modules so we exercise the prerendered HTML before React.
  async function beforeHydration(path, check) {
    let resume;
    const ready = new Promise((resolve) => {
      resume = resolve;
    });
    const pause = async (route) => {
      if (route.request().resourceType() === "script") await ready;
      await route.fallback();
    };
    await p.route("**/*", pause);
    try {
      const response = await p.goto(site + path, {
        waitUntil: "commit",
        timeout: 35000,
      });
      assert.equal(response?.status(), 200);
      await p.locator("[data-static-search]").waitFor({ state: "attached" });
      await check();
    } finally {
      resume();
      await p.unroute("**/*", pause);
    }
    await p.waitForLoadState("load");
  }
  await beforeHydration("/browse?q=mercury", async () => {
    await p.locator("[data-search-loading]").waitFor();
    assert.equal(
      await p.locator('#main a[href^="/entry/"]:visible').count(),
      0,
    );
  });
  await p
    .locator('#main a[href="/entry/mcp/mercury-mcp-server"]:visible')
    .first()
    .waitFor();
  await beforeHydration(
    "/compare?ids=mcp/playwright-mcp-server,mcp/browserbase-mcp-server",
    async () => {
      await p.locator("[data-search-loading]").waitFor();
    },
  );
  await p.getByRole("heading", { name: "2 resources side by side" }).waitFor();
  await size(375);
  await beforeHydration("/compare", async () => {
    await p
      .getByRole("searchbox", { name: "Filter comparisons" })
      .fill("jCodeMunch");
  });
  await size(375);

  await p.getByRole("link", { name: /Find code in a repository/ }).waitFor();
  await p
    .getByRole("status")
    .filter({ hasText: /^1 comparison$/ })
    .waitFor();
  await size(1440);
  await open("/guides");
  await size(375);
  const path = "/entry/guides/choose-claude-extension-surface";
  assert.equal(
    await p
      .getByRole("link", { name: "Choose a Claude extension type" })
      .getAttribute("href"),
    path,
  );
  await open(path);
  const panel = p
    .locator("details")
    .filter({ hasText: "Use with an AI assistant" })
    .last();
  await panel.locator("summary").click();
  await panel
    .getByRole("button", { name: "Copy Markdown", exact: true })
    .click();
  const markdown = await p.evaluate(() => navigator.clipboard.readText());
  assert(markdown.includes("URL: " + site + path + "\n"));
  assert(markdown.includes("## Prerequisites"));
  await size(375);
  await size(1440);
  const rpc = await fetch(site + "/api/mcp", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "Sec-GPC": "1",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "recommend",
        arguments: {
          task: "reproduce a browser bug against localhost",
          category: "mcp",
          platform: "codex",
          limit: 1,
        },
      },
    }),
  });
  assert.equal(rpc.status, 200);
  const { result } = await rpc.json();
  assert.equal(
    result.content.length,
    1,
    "Opted-out checks must receive no conversation handle",
  );
  const pick = (result.structuredContent ?? JSON.parse(result.content[0].text))
    .recommendations[0];
  assert.equal(pick.slug, "playwright-mcp-server");
  assert(pick.hasSafetyNotes && pick.hasPrivacyNotes && pick.workflow.check);
  assert.equal(
    pick.workflow.comparisonUrl,
    site + "/compare/browser-automation-mcp-servers",
  );
  console.log(
    "Comparison filter, guide Markdown and hosted task recommendation passed",
  );
  await open("/compare/database-mcp-servers");
  assert.equal(
    await p.locator('link[rel="canonical"]').first().getAttribute("href"),
    site + "/compare/database-mcp-servers",
  );
  assert.equal(await p.locator("#database-access").count(), 1);
  for (const [path, needle] of [
    ["/sitemap.xml", "/compare/database-mcp-servers"],
    ["/feed.xml", "<rss"],
    ["/atom.xml", "<feed"],
    ["/api/registry/search?q=postgres&category=mcp", "postgres-mcp-pro"],
    ["/api/registry/entries/mcp/github-mcp-server", "github-mcp-server"],
  ]) {
    const r = await fetch(site + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    assert.equal(r.status, 200, path);
    assert((await r.text()).includes(needle), path);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Sponsorship, submission UI, canonical, feeds and read-only APIs passed",
  );
} finally {
  await browser.close();
}
