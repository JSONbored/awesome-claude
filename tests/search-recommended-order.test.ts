import { describe, expect, it } from "vitest";

import {
  recommendedScore,
  search,
  sourceRepoShares,
  sourceStarPoints,
} from "../apps/web/src/data/search";
import type { Entry } from "../apps/web/src/types/registry";

function entry(overrides: Partial<Entry>): Entry {
  return {
    category: "mcp",
    slug: "example",
    title: "Example",
    description: "Example description",
    author: "Example",
    tags: [],
    platforms: ["claude-code"],
    installType: "manual",
    trust: "unverified",
    source: "unverified",
    dateAdded: "2026-01-01",
    ...overrides,
  };
}

// The default browse order once gave HeyClaude's own packages +32 (first-party
// +12 and a package-verified bonus only they can earn), so all 67 of them
// filled the first pages of /browse ahead of every community listing.
describe("recommended order", () => {
  const notes = {
    safetyNotes: "Runs locally.",
    privacyNotes: "Sends nothing.",
  };

  it("scores a first-party package like any source-backed entry", () => {
    const own = entry({
      source: "first-party",
      packageVerified: true,
      ...notes,
    });
    const community = entry({ source: "source-backed", ...notes });
    expect(recommendedScore(own)).toBe(recommendedScore(community));
  });

  it("puts a newer community listing above an older first-party package", () => {
    const own = entry({
      slug: "own-pack",
      source: "first-party",
      packageVerified: true,
      trust: "trusted",
      dateAdded: "2026-06-01",
      ...notes,
    });
    const community = entry({
      slug: "community-server",
      source: "source-backed",
      dateAdded: "2026-12-01",
      ...notes,
    });
    expect(search({}, [own, community]).map((item) => item.slug)).toEqual([
      "community-server",
      "own-pack",
    ]);
  });

  it("still ranks documented, source-backed listings above bare ones", () => {
    const bare = entry({
      slug: "bare",
      source: "external",
      dateAdded: "2026-12-09",
    });
    const documented = entry({
      slug: "documented",
      source: "source-backed",
      dateAdded: "2026-12-01",
      ...notes,
    });
    expect(
      search({ sort: "popular" }, [bare, documented]).map((item) => item.slug),
    ).toEqual(["documented", "bare"]);
  });

  // Nearly every listing has the same evidence, so the order was the date
  // added: "Top MCP servers" showed the newest ones.
  describe("source repository stars", () => {
    const repo = (repository: string, stars?: number): Entry["repoStats"] => ({
      repository,
      url: `https://github.com/${repository}`,
      appliesTo: "listing_source_repo",
      ...(typeof stars === "number" ? { stars } : {}),
    });
    const listed = (slug: string, overrides: Partial<Entry>) =>
      entry({ slug, source: "source-backed", ...notes, ...overrides });

    it("puts a widely starred server above a newer one with few stars", () => {
      const established = listed("established", {
        dateAdded: "2026-01-01",
        repoStats: repo("acme/established", 48_000),
      });
      const fresh = listed("fresh", {
        dateAdded: "2026-12-01",
        repoStats: repo("acme/fresh", 12),
      });
      expect(search({}, [fresh, established]).map((item) => item.slug)).toEqual(
        ["established", "fresh"],
      );
    });

    it("weighs evidence beside stars: a documented listing beats a bare one with more", () => {
      const documented = listed("documented", {
        repoStats: repo("acme/documented", 900),
      });
      const bare = entry({
        slug: "bare",
        source: "external",
        repoStats: repo("acme/bare", 2_000),
      });
      expect(search({}, [bare, documented]).map((item) => item.slug)).toEqual([
        "documented",
        "bare",
      ]);
    });

    it("counts a listing with no star count as a 100-star one", () => {
      const hosted = listed("hosted", {});
      const unread = listed("unread", { repoStats: repo("acme/unread") });
      expect(sourceStarPoints(hosted)).toBe(12);
      expect(sourceStarPoints(unread)).toBe(12);
      expect(
        sourceStarPoints(
          listed("gone", {
            repoStats: { ...repo("acme/gone", 71_000), archived: true },
          }),
        ),
      ).toBe(0);
      expect(
        sourceStarPoints(listed("small", { repoStats: repo("acme/small", 5) })),
      ).toBeLessThan(12);
      expect(
        sourceStarPoints(
          listed("large", { repoStats: repo("acme/large", 5_000) }),
        ),
      ).toBeGreaterThan(12);
    });

    it("stops at 100,000 stars", () => {
      expect(
        sourceStarPoints(listed("a", { repoStats: repo("acme/a", 100_000) })),
      ).toBe(30);
      expect(
        sourceStarPoints(listed("b", { repoStats: repo("acme/b", 900_000) })),
      ).toBe(30);
    });

    it("splits a shared repository's stars between its listings", () => {
      const first = listed("first", {
        repoStats: repo("acme/monorepo", 16_000),
      });
      const second = listed("second", {
        repoStats: repo("Acme/Monorepo", 16_000),
      });
      const alone = listed("alone", { repoStats: repo("acme/alone", 16_000) });
      const shares = sourceRepoShares([first, second, alone]);
      expect(shares.get("acme/monorepo")).toBe(2);
      expect(sourceStarPoints(first, shares)).toBeLessThan(
        sourceStarPoints(alone, shares),
      );
      expect(sourceStarPoints(first, shares)).toBe(
        sourceStarPoints(second, shares),
      );
      expect(
        search({}, [first, alone, second]).map((item) => item.slug)[0],
      ).toBe("alone");
    });

    it("never gives HeyClaude's own packages the directory's stars", () => {
      const own = listed("own-pack", {
        source: "first-party",
        repoStats: repo("jsonbored/awesome-claude", 90_000),
      });
      expect(sourceStarPoints(own)).toBe(12);
    });

    it("reads stars only where the listing is the repository's own software", () => {
      // A NestJS skill names nestjs/nest; those stars are not the skill's.
      const skill = listed("nest-skill", {
        category: "skills",
        repoStats: repo("nestjs/nest", 76_000),
      });
      const tool = listed("tool", {
        category: "tools",
        repoStats: repo("acme/tool", 76_000),
      });
      const reference = listed("reference", {
        repoStats: {
          ...repo("acme/upstream", 76_000),
          appliesTo: "upstream_reference",
        },
      });
      expect(sourceStarPoints(skill)).toBe(12);
      expect(sourceStarPoints(reference)).toBe(12);
      expect(sourceStarPoints(tool)).toBeGreaterThan(28);
    });

    it("leaves the newest and title sorts alone", () => {
      const starred = listed("b-starred", {
        title: "B",
        dateAdded: "2026-01-01",
        repoStats: repo("acme/b", 90_000),
      });
      const recent = listed("a-recent", {
        title: "A",
        dateAdded: "2026-12-01",
      });
      expect(search({ sort: "newest" }, [starred, recent])[0].slug).toBe(
        "a-recent",
      );
      expect(search({ sort: "title" }, [starred, recent])[0].slug).toBe(
        "a-recent",
      );
    });
  });
});
