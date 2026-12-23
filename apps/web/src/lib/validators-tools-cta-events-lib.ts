/**
 * Pure analytics helpers for the pages that check a setup.
 *
 * They count which check people use and how much it finds. Nothing of what was
 * checked is in them.
 */

export const VALIDATORS_TOOLS_SURFACE = "validators-tools";

export type ValidatorsToolId = "skill-package" | "mcp-config" | "plugin";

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
