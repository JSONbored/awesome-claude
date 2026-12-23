/**
 * Pure analytics helpers for the pages that check a setup, and for the figures
 * on the coverage of reviews.
 *
 * They count which check people use and how much it finds. Nothing of what was
 * checked is in them.
 */

export const VALIDATORS_TOOLS_SURFACE = "validators-tools";

export type ValidatorsToolId = "skill-package" | "mcp-config" | "plugin";
export type ValidatorsSummaryStatId =
  "entries" | "source-backed" | "safety-coverage" | "needs-attention";

export function validatorsToolCardAnalyticsEvent(): string {
  return "validators_tool_card_click";
}

export function validatorsToolCardAnalyticsData(toolId: ValidatorsToolId, toolCount: number) {
  return {
    surface: VALIDATORS_TOOLS_SURFACE,
    toolId,
    toolCount,
  };
}

export function validatorsCheckAnalyticsEvent(): string {
  return "validators_check_run";
}

export function validatorsCheckAnalyticsData(
  toolId: ValidatorsToolId,
  itemCount: number,
  errorCount: number,
  warningCount: number,
) {
  return {
    surface: VALIDATORS_TOOLS_SURFACE,
    toolId,
    itemCount,
    errorCount,
    warningCount,
  };
}

export function validatorsSummaryStatAnalyticsEvent(): string {
  return "validators_summary_stat_click";
}

export function validatorsSummaryStatAnalyticsData(
  statId: ValidatorsSummaryStatId,
  destination: "browse" | "quality",
) {
  return {
    surface: VALIDATORS_TOOLS_SURFACE,
    statId,
    destination,
  };
}

export type ValidatorsSummaryStatDestination = {
  to: "/browse" | "/quality";
  search?: { source?: string };
  destination: "browse" | "quality";
};

/** Map a validators summary headline stat to browse/quality egress. */
export function validatorsSummaryStatDestination(
  statId: string,
): ValidatorsSummaryStatDestination | null {
  switch (statId) {
    case "entries":
      return { to: "/browse", destination: "browse" };
    case "safety-coverage":
      return { to: "/quality", destination: "quality" };
    case "source-backed":
      return {
        to: "/browse",
        search: { source: "source-backed" },
        destination: "browse",
      };
    case "needs-attention":
      return { to: "/quality", destination: "quality" };
    default:
      return null;
  }
}
