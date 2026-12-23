/**
 * Public registry presentation surface.
 *
 * Pure count formatting, preview/copy builders, distribution badges, and access
 * summaries live in `presentation-lib.js`. This module re-exports that surface
 * so existing `@heyclaude/registry/presentation` and package-root imports stay
 * unchanged.
 */
export {
  compactCount,
  parseAbbreviatedCount,
  firstUsefulLine,
  extractConfigCommand,
  buildCollectionSequence,
  getPreviewLine,
  appendLabeledBlock,
  getCopyText,
  agentPrompt,
  buildSubagentFile,
  buildSkillFile,
  skillPageInstallCommand,
  buildCommandFile,
  commandFilePath,
  reusableBody,
  getDistributionBadges,
  getEntryAccessSummary,
} from "./presentation-lib.js";
export {
  buildAgentHarnessVariants,
  buildRuleHarnessVariants,
  buildMcpHarnessVariants,
  parseMcpServers,
  setupLink,
} from "./harness-variants-lib.js";
export {
  INSTALL_PLAN_CATEGORIES,
  INSTALL_PLAN_CLIENTS,
  buildInstallPlan,
  installPlanClients,
  installsByCommand,
} from "./install-plan-lib.js";
