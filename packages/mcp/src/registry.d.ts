export type RegistryToolResult = {
  ok: boolean;
  [key: string]: unknown;
};

export type RegistryArtifactLoaders = {
  dataDir?: string;
  readJsonArtifact?: <T = unknown>(relativePath: string) => Promise<T>;
  readTextArtifact?: (relativePath: string) => Promise<string>;
  /**
   * Opt-in cache for parsed JSON artifacts, keyed by absolute file path. The
   * default filesystem loader memoizes immutable registry artifacts into this
   * map so a long-lived process parses each one once. Ignored when a custom
   * `readJsonArtifact` loader is supplied. `createHeyClaudeMcpServer` provides
   * a fresh per-instance map automatically.
   */
  artifactCache?: Map<string, unknown>;
};

export const hostedTools: Array<{
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}>;
export const packageVersion: string;

export const READ_ONLY_TOOL_NAMES: string[];
export const LOCAL_DRAFT_TOOL_NAMES: string[];
export const TOOL_DEFINITIONS: Array<{
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
}>;

/** Every operation a tool can run, first the one it runs by default. */
export const TOOL_OPERATIONS: Record<string, string[]>;
/** The operation a tool call runs and its arguments, or an error. */
export function resolveToolOperation(
  name: string,
  args?: Record<string, unknown>,
): { operation: string; args: Record<string, unknown> } | { error: string };
/** The draft fields a duplicate search reads. */
export const DRAFT_IDENTITY_FIELDS: string[];
export function draftIdentityFields(
  fields?: Record<string, unknown>,
): Record<string, unknown>;

export const MCP_PUBLIC_POLICY: Record<string, unknown>;
export const RESOURCE_TEMPLATES: Array<Record<string, unknown>>;
export const PROMPT_DEFINITIONS: Array<Record<string, unknown>>;

export function searchRegistry(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function planWorkflowToolbox(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function recommendForTask(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getServerInfo(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function listCategoryEntries(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getRecentUpdates(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getRelatedEntries(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getEntryDetail(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getCopyableAsset(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function compareEntries(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getRegistryStats(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getClientSetup(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function listRegistryResources(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<Record<string, unknown>>;

export function listRegistryResourceTemplates(): Record<string, unknown>;

export function readRegistryResource(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders & {
    publicApiBaseUrl?: string;
    fetchPublicApi?: (apiPath: string) => Promise<unknown>;
  },
): Promise<Record<string, unknown>>;

export function listRegistryPrompts(): Record<string, unknown>;

export function getRegistryPrompt(
  args?: Record<string, unknown>,
): Record<string, unknown>;

export function getCompatibility(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getInstallGuidance(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getPlatformAdapter(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getEntryInstallPlan(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders & {
    publicApiBaseUrl?: string;
    fetchPublicApi?: (apiPath: string) => Promise<unknown>;
  },
): Promise<RegistryToolResult>;

export function listDistributionFeeds(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getSubmissionSchema(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function validateSubmissionDraft(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function searchDuplicateRegistryEntries(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function buildSubmissionUrls(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getCategorySubmissionGuidance(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function prepareSubmissionDraft(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getSubmissionExamples(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function reviewSubmissionDraft(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function getSubmissionPolicy(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function explainEntryTrust(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function reviewEntrySafety(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function compareEntryTrust(
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export function listRegistryRecent(
  options?: RegistryArtifactLoaders & {
    publicApiBaseUrl?: string;
    fetchPublicApi?: (apiPath: string) => Promise<unknown>;
  },
): Promise<RegistryToolResult>;

export function listRegistryTrending(
  options?: RegistryArtifactLoaders & {
    publicApiBaseUrl?: string;
    fetchPublicApi?: (apiPath: string) => Promise<unknown>;
  },
): Promise<RegistryToolResult>;

export function listJobsActive(
  options?: RegistryArtifactLoaders & {
    publicApiBaseUrl?: string;
    fetchPublicApi?: (apiPath: string) => Promise<unknown>;
  },
): Promise<RegistryToolResult>;

export function callRegistryTool(
  name: string,
  args?: Record<string, unknown>,
  options?: RegistryArtifactLoaders,
): Promise<RegistryToolResult>;

export {
  SearchRegistryInputSchema,
  PlanWorkflowToolboxInputSchema,
  RecommendForTaskInputSchema,
  GetServerInfoInputSchema,
  ListCategoryEntriesInputSchema,
  RecentUpdatesInputSchema,
  RelatedEntriesInputSchema,
  EntryDetailInputSchema,
  CopyableAssetInputSchema,
  CompareEntriesInputSchema,
  RegistryStatsInputSchema,
  ClientSetupInputSchema,
  CompatibilityInputSchema,
  InstallGuidanceInputSchema,
  PlatformAdapterInputSchema,
  EntryInstallPlanInputSchema,
  ListDistributionFeedsInputSchema,
  SubmissionFieldsSchema,
  GetSubmissionSchemaInputSchema,
  ValidateSubmissionDraftInputSchema,
  SearchDuplicateEntriesInputSchema,
  BuildSubmissionUrlsInputSchema,
  CategorySubmissionGuidanceInputSchema,
  PrepareSubmissionDraftInputSchema,
  GetSubmissionExamplesInputSchema,
  ReviewSubmissionDraftInputSchema,
  SubmissionPolicyInputSchema,
  ExplainEntryTrustInputSchema,
  ReviewEntrySafetyInputSchema,
  CompareEntryTrustInputSchema,
  OPERATION_INPUT_SCHEMAS,
  TOOL_INPUT_SCHEMAS,
  jsonSchemaForTool,
  jsonSchemaForToolOutput,
  parseOperationArguments,
  parseToolArguments,
  formatZodError,
} from "./schemas.js";
