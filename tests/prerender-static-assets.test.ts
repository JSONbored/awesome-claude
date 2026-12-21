import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { ogCardKey } from "@/lib/og-image";
import { renderOgPng } from "@/lib/og-render.server";
import {
  cardOptions,
  renderStaticCard,
} from "../apps/web/scripts/prerender-card";

import {
  dynamic,
  isSocialCard,
  pageAssetRefs,
} from "../apps/web/scripts/prerender-static.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

describe("social card responses", () => {
  it("renders real entry and keyed cards offline with the branded accent", async () => {
    const root = path.join(repoRoot, "apps/web/public");
    const entry = new URL("https://heyclau.de/og/mcp/heyclaude-mcp");
    const query = new URLSearchParams({
      title: 'Search & compare "tools" <example>',
      eyebrow: "Guides",
      description: "Test a workflow.",
    }).toString();
    const generic = new URL(
      `https://heyclau.de/og/p/${ogCardKey(query)}.png?${query}`,
    );
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("offline"));
    try {
      const [a, b] = await Promise.all([
        renderStaticCard(entry, root),
        renderStaticCard(generic, root),
      ]);
      expect(isSocialCard(a)).toBe(true);
      expect(isSocialCard(b)).toBe(true);
      expect(a.equals(b)).toBe(false);
      const pixel = await sharp(a)
        .extract({ left: 3, top: 20, width: 1, height: 1 })
        .removeAlpha()
        .raw()
        .toBuffer();
      expect(pixel.toString("hex")).toBe("7cd17c");
      const preview = await renderOgPng(await cardOptions(generic, root));
      expect(preview.headers.get("content-type")).toBe("image/png");
      expect(Buffer.from(await preview.arrayBuffer())).toEqual(b);
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });

  it("rejects mismatched card keys and invalid paths before reading entries", async () => {
    for (const ref of [
      "/og/p/abc.png?title=no",
      "/og/mcp/a%2Fb",
      "/og/mcp/x.json",
    ]) {
      await expect(
        cardOptions(new URL(ref, "https://heyclau.de"), "unused"),
      ).rejects.toThrow("Invalid social card");
    }
  });

  it("accepts the branded card and rejects empty, partial or incorrectly sized PNGs", () => {
    const png = fs.readFileSync(
      path.join(repoRoot, "apps/web/public/og-image.png"),
    );
    expect(isSocialCard(png)).toBe(true);
    expect(isSocialCard(Buffer.alloc(0))).toBe(false);
    expect(isSocialCard(png.subarray(0, -1))).toBe(false);
    expect(isSocialCard(Buffer.alloc(100))).toBe(false);
    const wrongSize = Buffer.from(png);
    wrongSize.writeUInt32BE(32, 16);
    expect(isSocialCard(wrongSize)).toBe(false);
  });
});

// The prerender ships every OG card and badge a built page names as a static file, so the Worker (10 ms of CPU a
// request on Workers Free) never renders one.
describe("pageAssetRefs", () => {
  const site = "https://heyclau.de";

  it("collects a page's same-origin og:image and twitter:image cards, decoded", () => {
    const html = [
      '<meta property="og:image" content="https://heyclau.de/og/p/0123456789abcdef.png?title=A&amp;eyebrow=B"/>',
      '<meta name="twitter:image" content="https://heyclau.de/og/p/0123456789abcdef.png?title=A&amp;eyebrow=B"/>',
      '<meta content="https://heyclau.de/og/mcp/server" property="og:image">',
    ].join("");
    expect([...pageAssetRefs("/best/x", html, site)]).toEqual([
      "/og/p/0123456789abcdef.png?title=A&eyebrow=B",
      "/og/mcp/server",
    ]);
  });

  it("ignores other origins, the static default card and non-image meta", () => {
    const html = [
      '<meta property="og:image" content="https://elsewhere.example/og/p/x.png"/>',
      '<meta property="og:image" content="https://heyclau.de/og-image.png"/>',
      '<meta property="og:url" content="https://heyclau.de/og/p/x.png"/>',
      '<meta property="og:image" content="http://[bad"/>',
      '<meta property="og:image"/>',
    ].join("");
    expect([...pageAssetRefs("/tags/x", html, site)]).toEqual([]);
  });

  it("names an entry page's README badge and registry API answer", () => {
    expect([...pageAssetRefs("/entry/skills/demo", "", site)]).toEqual([
      "/badge/skills/demo.svg",
      "/api/registry/entries/skills/demo",
    ]);
    expect([...pageAssetRefs("/entry/skills", "", site)]).toEqual([]);
  });
});

describe("static image headers", () => {
  const headersFile = fs.readFileSync(
    path.join(repoRoot, "apps/web/public/_headers"),
    "utf8",
  );
  const block = (rule: string) =>
    headersFile.split(`\n${rule}\n`)[1]?.split(/\n\/\S/)[0] ?? "";

  it("serves the extensionless /og/<category>/<slug> cards as PNG", () => {
    expect(block("/og/*")).toContain("! Content-Type");
    expect(block("/og/*")).toContain("Content-Type: image/png");
  });

  it("keeps the registry API and api-catalog types once they are static files", () => {
    expect(block("/api/registry/*")).toContain(
      "Content-Type: application/json; charset=utf-8",
    );
    expect(block("/.well-known/api-catalog")).toContain(
      "Content-Type: application/linkset+json; charset=utf-8",
    );
  });

  it("keeps the feeds' own types once they are static files", () => {
    expect(block("/feed.xml")).toContain("Content-Type: application/rss+xml");
    expect(block("/feeds/*")).toContain("Content-Type: application/rss+xml");
    expect(block("/atom.xml")).toContain("Content-Type: application/atom+xml");
  });
});

describe("which pages stay on the Worker", () => {
  it("prerenders the form pages and the job board and brief hubs", () => {
    for (const path of [
      "/claim",
      "/submit",
      "/tools/submit",
      "/subscriptions",
      "/jobs",
      "/jobs/post",
      "/brief",
      "/mcp",
      "/feeds/mcp.xml",
    ]) {
      expect(dynamic(path), path).toBe(false);
    }
  });

  it("keeps endpoints and single D1 records on the Worker", () => {
    for (const path of [
      "/api/jobs",
      "/u/api/send",
      "/search",
      "/og",
      "/badge/mcp/x.svg",
      "/jobs/acme-engineer",
      "/brief/3",
      "/brief/approve",
      "/feeds/trending.xml",
    ]) {
      expect(dynamic(path), path).toBe(true);
    }
  });
});

describe("pages a rendered page links to", () => {
  it("keeps same-origin page paths and leaves out queries, files, assets and dynamic routes", async () => {
    const { pageLinks } =
      await import("../apps/web/scripts/prerender-static.mjs");
    const html = [
      '<a href="/tags/music-production">',
      '<a class="x" href="/tags/notion/">',
      '<a href="https://heyclau.de/contributors/xeroapi?ref=1#top">',
      '<a href="https://example.com/tags/elsewhere">',
      '<a href="/og/p/abc.png">',
      '<a href="/assets/app.js">',
      '<a href="/api/registry/search?q=x">',
      '<a href="/jobs/some-listing">',
      '<a href="/feeds/all.xml">',
      '<a href="//evil.example/x">',
      '<link href="/tags/from-a-link-tag">',
    ].join("\n");
    expect([...pageLinks(html, "https://heyclau.de")].sort()).toEqual([
      "/contributors/xeroapi",
      "/tags/music-production",
      "/tags/notion",
    ]);
  });
});
