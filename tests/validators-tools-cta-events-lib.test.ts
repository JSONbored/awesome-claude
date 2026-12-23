import { describe, expect, it } from "vitest";
import {
  VALIDATORS_TOOLS_SURFACE,
  validatorsSummaryStatAnalyticsData,
  validatorsSummaryStatAnalyticsEvent,
  validatorsSummaryStatDestination,
  validatorsToolCardAnalyticsData,
  validatorsToolCardAnalyticsEvent,
} from "@/lib/validators-tools-cta-events";

describe("analytics of the pages that check a setup", () => {
  it("names the card that was chosen", () => {
    expect(validatorsToolCardAnalyticsEvent()).toBe(
      "validators_tool_card_click",
    );
    expect(validatorsToolCardAnalyticsData("plugin", 3)).toEqual({
      surface: VALIDATORS_TOOLS_SURFACE,
      toolId: "plugin",
      toolCount: 3,
    });
  });

  it("maps the figures on reviews to the pages behind them", () => {
    expect(validatorsSummaryStatAnalyticsEvent()).toBe(
      "validators_summary_stat_click",
    );
    expect(validatorsSummaryStatAnalyticsData("entries", "browse")).toEqual({
      surface: VALIDATORS_TOOLS_SURFACE,
      statId: "entries",
      destination: "browse",
    });
    expect(validatorsSummaryStatDestination("entries")).toEqual({
      to: "/browse",
      destination: "browse",
    });
    expect(validatorsSummaryStatDestination("safety-coverage")).toEqual({
      to: "/quality",
      destination: "quality",
    });
    expect(validatorsSummaryStatDestination("source-backed")).toEqual({
      to: "/browse",
      search: { source: "source-backed" },
      destination: "browse",
    });
    expect(validatorsSummaryStatDestination("needs-attention")).toEqual({
      to: "/quality",
      destination: "quality",
    });
    expect(validatorsSummaryStatDestination("unknown")).toBeNull();
  });
});
