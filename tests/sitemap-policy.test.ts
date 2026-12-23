import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import {
  isSitemapIndexableEntry,
  sitemapEntryLastModified,
} from "@/lib/sitemap-policy";
import { repoRoot } from "./helpers/registry-fixtures";

describe("sitemap policy", () => {
  it("excludes noindex registry entries from indexable sitemap URLs", () => {
    expect(
      isSitemapIndexableEntry({
        category: "skills",
        slug: "draft-skill",
        title: "Draft Skill",
        description: "Draft skill.",
        robotsIndex: false,
        tags: [],
        keywords: [],
      } as any),
    ).toBe(false);
  });

  it("advertises tools entries unless they opt out via robotsIndex:false", () => {
    expect(
      isSitemapIndexableEntry({
        category: "tools",
        slug: "indexable-tool",
        title: "Indexable Tool",
        description: "A tool listing.",
        tags: [],
        keywords: [],
      } as any),
    ).toBe(true);

    expect(
      isSitemapIndexableEntry({
        category: "tools",
        slug: "hidden-tool",
        title: "Hidden Tool",
        description: "A hidden tool listing.",
        robotsIndex: false,
        tags: [],
        keywords: [],
      } as any),
    ).toBe(false);
  });

  it("prefers content modified metadata for sitemap lastmod", () => {
    const lastModified = sitemapEntryLastModified({
      category: "skills",
      slug: "updated-skill",
      title: "Updated Skill",
      description: "Updated skill.",
      contentUpdatedAt: "2026-04-26T12:34:56.000Z",
      repoUpdatedAt: "2026-04-20T00:00:00.000Z",
      dateAdded: "2026-04-01",
      tags: [],
      keywords: [],
    } as any);

    expect(lastModified?.toISOString()).toBe("2026-04-26T12:34:56.000Z");
  });

  it("includes machine-readable distribution surfaces in the sitemap source", () => {
    const source = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/routes/sitemap[.]xml.ts"),
      "utf8",
    );
    expect(source).toContain('"/llms.txt"');
    expect(source).toContain('"/llms-full.txt"');
    expect(source).toContain('"/feed.xml"');
    expect(source).toContain('"/atom.xml"');
    expect(source).toContain('"/feeds/trending.xml"');
    // /data/** is robots-disallowed, so it must not be advertised in the sitemap.
    expect(source).not.toContain('"/data/feeds/index.json"');
    expect(source).toContain('"/validators"');
    expect(source).toContain('"/validators/coverage"');
    expect(source).toContain('"/validators/mcp-config"');
    expect(source).toContain('"/validators/skill-package"');
    expect(source).not.toContain("lastModified: new Date()");
    // Entry pages are filtered through the sitemap-indexable policy (advertises
    // every category, including `tools`, except robotsIndex:false entries).
    expect(source).toContain("ENTRIES.filter(isSitemapIndexableEntry)");
    // Category hub landing pages with per-category lastmod (that pass still
    // derives from reviewedAt ?? dateAdded by design — see #5472's scope).
    expect(source).toContain("categoryLastmod");
    expect(source).toContain("entry.reviewedAt ?? entry.dateAdded");
  });
});

describe("sitemap entry lastmod policy", () => {
  // sitemapEntryLastModified was fully tested but dead code: the route
  // reimplemented a weaker inline `reviewedAt ?? dateAdded` for entry URLs
  // (#5472). Pin the wiring: entry <lastmod> now comes from the helper applied
  // to the raw registry snapshot entry (the only shape that still carries the
  // contentUpdatedAt/repoUpdatedAt signals — buildEntry() drops them), and the
  // inline derivation survives only in the category-hub lastmod pass.
  it("derives entry lastmod from sitemapEntryLastModified, not the inline fallback", () => {
    const source = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/routes/sitemap[.]xml.ts"),
      "utf8",
    );
    expect(source).toContain("sitemapEntryLastModified(");
    expect(source).toContain("rawEntryByRef");
    expect(
      source.match(/entry\.reviewedAt \?\? entry\.dateAdded/g),
    ).toHaveLength(1);
  });

  it("accepts raw registry snapshot entries without DirectoryEntry-only fields", () => {
    expect(
      sitemapEntryLastModified({
        contentUpdatedAt: "2026-06-08T00:00:00.000Z",
      })?.toISOString(),
    ).toBe("2026-06-08T00:00:00.000Z");
    expect(sitemapEntryLastModified({})).toBeUndefined();
  });
});

describe("sitemap platform hub policy", () => {
  // Platform hubs with fewer than 2 entries are noindexed by for.$platform.tsx (#5537),
  // so the sitemap must not advertise them — the same pairing the tag pages get via
  // getIndexableTagGroups(). Pin the source: hubs are filtered by per-platform entry
  // counts instead of unconditionally listing every PLATFORM_LABEL key.
  it("only advertises platform hubs with at least 2 entries", () => {
    const source = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/routes/sitemap[.]xml.ts"),
      "utf8",
    );
    expect(source).toContain(
      ".filter((platform) => (platformCounts.get(platform) ?? 0) >= 2)",
    );
    expect(source).not.toContain(
      'Object.keys(PLATFORM_LABEL).map((platform) => urlItem(`/for/${platform}`, "0.6"))',
    );
  });
});
