import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ARTIFACT_CONTRACTS, CHANGELOG, RELEASE_NOTES } from "@/data/changelog";
import { ECOSYSTEM_FEEDS } from "@/data/ecosystem-feeds";
import {
  BEST_LISTS,
  BRIEF_ISSUES,
  ENTRIES,
  WEEKLY_BRIEF,
  hasBestListInstallTrust,
} from "@/data/entries";
import briefPreview from "@/generated/brief-preview.json";
import claimIndex from "../apps/web/public/data/claim-index.json";
import {
  CLAUDE_CONNECTOR_URL,
  CURSOR_CONNECTOR_URL,
  getIntegration,
} from "@/data/integrations";
import { PLATFORM_MATRIX } from "@/data/platforms";
import { seoClusterDefinitions } from "@/data/seo-cluster-definitions";
import { reviewCoverage } from "@/data/validators";
import { resolveClaimWebsiteUrl } from "@/lib/claim-website-url-lib";
import { repoRoot } from "./helpers/registry-fixtures";

describe("Atlas production data wiring", () => {
  it("preserves listing identity, search order, and canonical proof URLs in the claim picker", () => {
    expect(claimIndex).toHaveLength(ENTRIES.length);
    for (const [index, entry] of ENTRIES.entries()) {
      expect(claimIndex[index]).toMatchObject({
        category: entry.category,
        slug: entry.slug,
        title: entry.title,
        author: entry.author,
        websiteUrl: resolveClaimWebsiteUrl(entry, {}),
      });
    }
  });

  it("builds platform rows only from real registry entries", () => {
    const entryKeys = new Set(
      ENTRIES.map((entry) => `${entry.category}/${entry.slug}`),
    );
    const rows = Object.values(PLATFORM_MATRIX).flat();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(
        entryKeys.has(`${row.category}/${row.slug}`),
        `${row.category}/${row.slug}`,
      ).toBe(true);
    }
  });

  it("does not publish the old fake validator roster", () => {
    const source = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/data/validators.ts"),
      "utf8",
    );
    for (const fakeName of [
      "Jeremy Harris",
      "Marvin Wong",
      "Nora Patel",
      "Ops Guild",
      "Claude Workflows",
    ]) {
      expect(source).not.toContain(fakeName);
    }
  });

  it("counts the coverage of reviews from real entries", () => {
    const coverage = reviewCoverage();
    expect(coverage.total).toBe(ENTRIES.length);
    expect(coverage.areas).toHaveLength(8);
    for (const area of coverage.areas) {
      expect(area.entries, area.id).toBeGreaterThan(0);
      expect(area.needsAttention.length).toBeLessThanOrEqual(5);
      for (const part of [
        area.reviewed,
        area.sourceBacked,
        area.withSafetyNotes,
        area.withPrivacyNotes,
      ]) {
        expect(part, area.id).toBeLessThanOrEqual(area.entries);
      }
    }
    // The page reads it from a file.
    expect(JSON.parse(JSON.stringify(coverage))).toEqual(coverage);
  });

  it("derives ecosystem feed metadata from artifact contracts", () => {
    const contractsByPath = new Map(
      ARTIFACT_CONTRACTS.map((artifact) => [artifact.path, artifact]),
    );
    expect(ECOSYSTEM_FEEDS.length).toBeGreaterThan(0);
    for (const feed of ECOSYSTEM_FEEDS) {
      const contract = contractsByPath.get(feed.path);
      expect(contract, feed.path).toBeTruthy();
      expect(feed.bytes).toBe(contract?.bytes);
      expect(feed.sha256).toBe(contract?.sha256);
      expect(feed.sha256).not.toContain("…");
    }
  });

  it("derives changelog and release-note rows from registry artifact changes", () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    expect(RELEASE_NOTES.length).toBeGreaterThan(0);
    expect(CHANGELOG.map((change) => change.kind)).toContain("added");
    expect(CHANGELOG.every((change) => change.hash.length > 0)).toBe(true);

    const [latest] = RELEASE_NOTES;
    expect(latest.stream).toBe("release");
    expect(latest.title).toMatch(/registry entr(?:y|ies) changed/);
    expect(latest.diff).toBeTruthy();
  });

  it("keeps linked public feed URLs backed by real routes or artifacts", () => {
    const appShell = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/components/app-shell.tsx"),
      "utf8",
    );
    const appShellFeedDestinations = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/lib/app-shell-cta-events-lib.ts"),
      "utf8",
    );
    const feedsRoute = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/routes/feeds.$slug.ts"),
      "utf8",
    );
    const sitemapRoute = fs.readFileSync(
      path.join(repoRoot, "apps/web/src/routes/sitemap[.]xml.ts"),
      "utf8",
    );
    const retiredFeedPath = ["/feeds", "ecosystem.json"].join("/");

    expect(appShellFeedDestinations).toContain("/data/feeds/index.json");
    expect(appShell).not.toContain(retiredFeedPath);
    expect(appShellFeedDestinations).not.toContain(retiredFeedPath);
    expect(feedsRoute).toContain('slug === "trending"');
    expect(sitemapRoute).toContain('"/feeds/trending.xml"');
    // /data/** is robots-disallowed, so it is intentionally excluded from the sitemap.
    expect(sitemapRoute).not.toContain('"/data/feeds/index.json"');
  });

  it("keeps first-party MCP integration metadata aligned with the package", () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "packages/mcp/package.json"), "utf8"),
    ) as { version: string };
    expect(getIntegration("mcp-server")?.version).toBe(packageJson.version);
  });

  it("prefills Claude's custom connector dialog with the public remote endpoint", () => {
    const url = new URL(CLAUDE_CONNECTOR_URL);
    expect(url.origin + url.pathname).toBe(
      "https://claude.ai/customize/connectors",
    );
    const endpoint = getIntegration("mcp-server")?.install?.find(
      (item) => item.client === "Remote HTTP",
    )?.snippet;
    expect(endpoint).toBe("https://heyclau.de/api/mcp");
    expect([...url.searchParams]).toEqual([
      ["modal", "add-custom-connector"],
      ["connectorName", "HeyClaude"],
      ["connectorUrl", endpoint],
    ]);
    const cursor = new URL(CURSOR_CONNECTOR_URL);
    expect(cursor.protocol).toBe("cursor:");
    expect(cursor.searchParams.get("name")).toBe("heyclaude");
    expect(JSON.parse(atob(cursor.searchParams.get("config")!))).toEqual({
      url: endpoint,
    });
  });

  it("does not treat source-backed body copy as install trust", () => {
    const entry = {
      category: "skills",
      slug: "source-backed-body-copy",
      title: "Source-backed body copy",
      description: "A source-backed entry with only full body copy.",
      author: "Example",
      tags: [],
      platforms: [],
      installType: "copy",
      fullCopy: "curl -fsSL https://example.invalid/install.sh | sh",
      source: "source-backed",
      trust: "review",
      dateAdded: "2026-01-01",
      packageVerified: false,
    } satisfies (typeof ENTRIES)[number];

    expect(hasBestListInstallTrust(entry)).toBe(false);
    expect(
      hasBestListInstallTrust({
        ...entry,
        installType: "cli",
        installCommand: "npx source-backed-example",
      }),
    ).toBe(false);
    expect(
      hasBestListInstallTrust({
        ...entry,
        source: "first-party",
        trust: "trusted",
      }),
    ).toBe(false);
  });

  it("keeps generated best lists and weekly brief backed by registry entries", () => {
    const entryRefs = new Set(
      ENTRIES.map((entry) => `${entry.category}/${entry.slug}`),
    );
    expect(BEST_LISTS.length).toBeGreaterThanOrEqual(20);
    expect(BEST_LISTS.map((list) => list.slug)).toContain(
      "agent-workflow-starter-kits",
    );
    expect(BEST_LISTS.map((list) => list.slug).sort()).toEqual(
      seoClusterDefinitions.map((definition) => definition.slug).sort(),
    );

    const definitionsBySlug = new Map(
      seoClusterDefinitions.map((definition) => [definition.slug, definition]),
    );
    for (const list of BEST_LISTS) {
      const definition = definitionsBySlug.get(list.slug);
      expect(definition, list.slug).toBeTruthy();
      expect(list.picks.length, list.slug).toBeGreaterThan(0);
      expect(list.picks.length, list.slug).toBeLessThanOrEqual(
        definition!.itemLimit,
      );
      expect(list.seoDescription).toBe(definition!.seoDescription);
      for (const pick of list.picks) {
        expect(entryRefs.has(pick.ref), `${list.slug}:${pick.ref}`).toBe(true);
        const entry = ENTRIES.find(
          (candidate) => `${candidate.category}/${candidate.slug}` === pick.ref,
        );
        expect(entry, `${list.slug}:${pick.ref}`).toBeTruthy();
        expect(definition!.categories).toContain(entry!.category);
        if (definition!.requireSource) {
          expect(entry!.source, `${list.slug}:${pick.ref}`).not.toBe(
            "unverified",
          );
        }
        if (definition!.requireInstallTrust) {
          expect(
            hasBestListInstallTrust(entry!),
            `${list.slug}:${pick.ref}`,
          ).toBe(true);
        }
      }
    }

    expect(
      fs.existsSync(path.join(repoRoot, "apps/web/src/lib/seo-clusters.ts")),
    ).toBe(false);

    for (const section of [
      WEEKLY_BRIEF.newEntries,
      WEEKLY_BRIEF.trustedInstalls,
      WEEKLY_BRIEF.sourceBackedPicks,
    ]) {
      expect(section.length).toBeGreaterThan(0);
      for (const item of section) {
        expect(entryRefs.has(item.ref), item.ref).toBe(true);
      }
    }
    expect(briefPreview).toEqual({
      latest: BRIEF_ISSUES[0] ?? null,
      newEntries: WEEKLY_BRIEF.newEntries,
      trustedInstalls: WEEKLY_BRIEF.trustedInstalls,
      sourceBackedPicks: WEEKLY_BRIEF.sourceBackedPicks,
    });
  });
});
