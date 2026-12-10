import { describe, expect, it } from "vitest";

import { recommendedScore, search } from "../apps/web/src/data/search";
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
});
