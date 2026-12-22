import { describe, expect, it } from "vitest";

import {
  trendingChipLabel,
  trendingMomentum,
  trendingReasonLabel,
} from "../apps/web/src/lib/trending-momentum-lib";

const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("trendingMomentum", () => {
  it("scores a fresh, active, popular source above a fresh quiet one", () => {
    const busy = trendingMomentum(
      {
        dateAdded: "2026-12-08",
        repoUpdatedAt: "2026-12-09T08:00:00Z",
        stars: 12_000,
      },
      NOW,
    );
    const quiet = trendingMomentum({ dateAdded: "2026-12-08", stars: 3 }, NOW);
    expect(busy.reasons).toEqual([
      "added_this_week",
      "upstream_active_week",
      "popular_source",
    ]);
    expect(busy.score).toBe(40 + 20 + 24);
    expect(quiet.reasons).toEqual(["added_this_week"]);
    expect(busy.score).toBeGreaterThan(quiet.score);
  });

  it("leaves out a project that its owner has archived", () => {
    expect(
      trendingMomentum(
        {
          dateAdded: "2026-12-08",
          repoUpdatedAt: "2026-12-09",
          stars: 71_000,
          archived: true,
        },
        NOW,
      ),
    ).toEqual({ score: 0, reasons: [] });
  });

  it("decays freshness by week, month and quarter", () => {
    expect(trendingMomentum({ dateAdded: "2026-11-20" }, NOW).reasons).toEqual([
      "added_this_month",
    ]);
    expect(trendingMomentum({ dateAdded: "2026-10-01" }, NOW).reasons).toEqual([
      "added_recently",
    ]);
  });

  it("leaves out dormant entries however popular or verified", () => {
    expect(
      trendingMomentum(
        {
          dateAdded: "2026-04-11",
          repoUpdatedAt: "2026-06-01T00:00:00Z",
          stars: 90_000,
          productionVerified: true,
        },
        NOW,
      ),
    ).toEqual({ score: 0, reasons: [] });
  });

  it("keeps an old listing whose upstream is shipping", () => {
    const result = trendingMomentum(
      {
        dateAdded: "2026-04-11",
        repoUpdatedAt: "2026-11-25T00:00:00Z",
        stars: 999,
      },
      NOW,
    );
    expect(result.reasons).toEqual(["upstream_active_month"]);
    expect(result.score).toBe(12 + 18);
  });

  it("never ranks first-party packages", () => {
    expect(
      trendingMomentum(
        {
          dateAdded: "2026-12-09",
          firstPartyPackage: true,
          productionVerified: true,
        },
        NOW,
      ),
    ).toEqual({ score: 0, reasons: [] });
  });

  it("caps star points and ignores bad dates and negative stars", () => {
    const huge = trendingMomentum(
      { dateAdded: "2026-12-09", stars: 10_000_000 },
      NOW,
    );
    expect(huge.score).toBe(40 + 30);
    expect(
      trendingMomentum({ dateAdded: "not a date", stars: -5 }, NOW).score,
    ).toBe(0);
    const future = trendingMomentum({ dateAdded: "2027-01-01" }, NOW);
    expect(future.reasons).toEqual(["added_this_week"]);
  });
});

describe("trending labels", () => {
  it("names the strongest reason in one word", () => {
    expect(trendingChipLabel(["added_this_week", "popular_source"])).toBe(
      "New",
    );
    expect(trendingChipLabel(["added_recently"])).toBe("Recent");
    expect(trendingChipLabel(["upstream_active_month"])).toBe("Active");
    expect(trendingChipLabel([])).toBe("Listed");
    expect(trendingChipLabel(undefined)).toBe("Listed");
  });

  it("reads reason codes as words, including unknown ones", () => {
    expect(trendingReasonLabel("upstream_active_week")).toBe(
      "Source repo updated this week",
    );
    expect(trendingReasonLabel("source_backed_fallback")).toBe(
      "Popular, source-backed",
    );
    expect(trendingReasonLabel("something_new")).toBe("something new");
  });
});
