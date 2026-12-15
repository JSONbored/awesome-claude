import { describe, expect, it } from "vitest";

import { toolListingTierInterest } from "../apps/web/src/lib/tool-listing-tier-lib";

describe("toolListingTierInterest", () => {
  it("defaults to 'free' for null or unknown values", () => {
    expect(toolListingTierInterest(null)).toBe("free");
    expect(toolListingTierInterest("enterprise")).toBe("free");
  });

  it("passes through an allow-listed tier", () => {
    expect(toolListingTierInterest("free")).toBe("free");
    expect(toolListingTierInterest("featured")).toBe("featured");
    expect(toolListingTierInterest("sponsored")).toBe("sponsored");
  });
});
