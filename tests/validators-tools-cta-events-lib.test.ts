import { describe, expect, it } from "vitest";
import {
  VALIDATORS_TOOLS_SURFACE,
  validatorsCheckAnalyticsData,
  validatorsCheckAnalyticsEvent,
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

  it("counts what a check found, and says nothing of what it read", () => {
    expect(validatorsCheckAnalyticsEvent()).toBe("validators_check_run");
    expect(validatorsCheckAnalyticsData("mcp-config", 3, 1, 4)).toEqual({
      surface: VALIDATORS_TOOLS_SURFACE,
      toolId: "mcp-config",
      itemCount: 3,
      errorCount: 1,
      warningCount: 4,
    });
  });
});
