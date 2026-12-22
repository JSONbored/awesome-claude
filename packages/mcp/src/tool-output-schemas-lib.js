/**
 * What each tool returns, as a JSON Schema for `outputSchema`.
 *
 * A client may check an answer against this schema, and one tool has several
 * views with different fields, so a property is typed only where every view
 * that returns it agrees; the rest are named and described. No property but
 * `ok` is required, and unlisted properties are allowed.
 */

const STRING = { type: "string" };
const INTEGER = { type: "integer" };
const BOOLEAN = { type: "boolean" };
const ARRAY = { type: "array" };
const OBJECT = { type: "object" };
/** A property whose type differs between views: named and described only. */
const any = (description) => ({ description });
const described = (schema, description) => ({ ...schema, description });

// A short card; its other fields (description, platforms, stars, trust
// flags) are optional and left to additionalProperties.
const CARD = {
  type: "object",
  required: ["key", "category", "slug", "title"],
};

const CARDS = { type: "array", items: CARD };

const ERROR = {
  type: "object",
  description:
    "Present when ok is false. code is invalid_request, not_found or unavailable.",
  required: ["code", "message"],
};

export const TOOL_OUTPUT_PROPERTIES = {
  search: {
    entries: described(CARDS, "Matching entries as short cards."),
    count: INTEGER,
    total: described(INTEGER, "When listing: every entry that matches."),
    offset: INTEGER,
    limit: INTEGER,
    nextOffset: described(
      { type: ["integer", "null"] },
      "When listing: the next page's offset, or null at the end.",
    ),
    since: any("With sort 'recent': the date filter applied."),
    filters: OBJECT,
    cardNote: STRING,
  },
  recommend: {
    recommendations: described(
      CARDS,
      "Ranked cards with score, reasons and caveats.",
    ),
    topPick: any("Key of the best match."),
    entries: described(CARDS, "Mode 'toolbox': the planned entries."),
    count: INTEGER,
    installPlan: described(ARRAY, "Setup steps for the returned entries."),
    trustSummary: OBJECT,
    notes: ARRAY,
    plannerNotes: ARRAY,
    categoryMix: ARRAY,
    cardNote: STRING,
  },
  entry: {
    key: described(STRING, "category:slug."),
    canonicalUrl: STRING,
    entry: described(OBJECT, "View 'detail': the full entry."),
    trust: OBJECT,
    bodyMode: STRING,
    bodyChars: described(INTEGER, "Length of the full body."),
    bodyTruncated: BOOLEAN,
    omittedFields: described(ARRAY, "Large fields left out of the detail."),
    primaryAsset: any("View 'asset': the main copyable asset."),
    assets: described(ARRAY, "View 'asset': every copyable asset."),
    entries: described(CARDS, "View 'related': similar entries."),
    count: INTEGER,
    cardNote: STRING,
  },
  compare: {
    entries: described(ARRAY, "One row per entry."),
    count: INTEGER,
    comparisonNotes: ARRAY,
    sharedTags: ARRAY,
    ranking: described(ARRAY, "By 'trust': entries by disclosed metadata."),
    bestDocumented: any("By 'trust': key of the best documented entry."),
    sharedGaps: described(ARRAY, "By 'trust': signals every entry lacks."),
  },
  trust: {
    key: STRING,
    title: STRING,
    canonicalUrl: STRING,
    trust: described(OBJECT, "View 'explain': every trust signal."),
    entries: described(ARRAY, "View 'review': one review per entry."),
    count: INTEGER,
    summary: OBJECT,
    reviewNotes: ARRAY,
  },
  install: {
    key: STRING,
    supported: any("View 'plan': false when the client loads no single file."),
    files: any("View 'plan': each file path with its content or config."),
    steps: any("View 'plan': the steps in order."),
    requiredSecrets: any(
      "View 'plan': what the user must supply. Kind env is a variable to set, setting and header are examples to replace in the file, option is an empty key that the server may need.",
    ),
    restartRequired: any("View 'plan': whether to restart the client."),
    runsCode: any("View 'plan': true for a script the client runs itself."),
    cli: any("View 'plan': the matching heyclaude-mcp install command."),
    installCommand: any("View 'guidance', or 'plan' for a skill."),
    configSnippet: any("View 'guidance'."),
    setupNote: any(
      "View 'guidance': where the config goes in this client, and what to set first.",
    ),
    setupLink: any(
      "View 'guidance': a link for the user to open. It opens the app's own form with the server filled in. setupNote says what else to do there.",
    ),
    safetyNotes: any("View 'guidance'."),
    privacyNotes: any("View 'guidance'."),
    platformCompatibility: any("A skill's support per client."),
  },
  about: {
    package: OBJECT,
    endpoint: described(OBJECT, "URL, transport and rate limit."),
    registry: described(OBJECT, "Entry counts and generation time."),
    tools: ARRAY,
    policy: described(OBJECT, "The read-only policy."),
    freshness: OBJECT,
    sourceSignals: OBJECT,
    artifacts: described(OBJECT, "Topic 'feeds': the data files."),
    categories: any("Topic 'feeds': feeds per category."),
    snippets: described(OBJECT, "Topic 'connect': config per client."),
    notes: ARRAY,
  },
  submission_guide: {
    categories: described(ARRAY, "Guidance, schema or examples per category."),
    schema: OBJECT,
    publicPolicy: OBJECT,
    reviewModel: any("How submissions are reviewed."),
    artifactPolicy: any("The policy on hosted downloads."),
    submissionGuidance: ARRAY,
  },
  submission_draft: {
    valid: described(BOOLEAN, "Whether the fields pass the category schema."),
    category: STRING,
    slug: STRING,
    errors: ARRAY,
    warnings: ARRAY,
    missingRequiredFields: ARRAY,
    recommendedAction: STRING,
    duplicateReview: described(OBJECT, "Action 'review': likely duplicates."),
    matches: described(ARRAY, "Action 'duplicates': likely duplicates."),
    count: INTEGER,
    prDraft: described(
      { type: ["object", "null"] },
      "Pull request title and body; null until the draft has a category.",
    ),
    submitUrl: STRING,
    reviewUrl: STRING,
    reviewChecklist: ARRAY,
    nextSteps: ARRAY,
  },
};

/** The `outputSchema` of one tool. */
export function toolOutputSchema(name) {
  if (!Object.hasOwn(TOOL_OUTPUT_PROPERTIES, name)) {
    throw new Error(`Unknown HeyClaude MCP tool output schema: ${name}`);
  }
  return {
    type: "object",
    properties: {
      ok: BOOLEAN,
      ...TOOL_OUTPUT_PROPERTIES[name],
      error: ERROR,
    },
    required: ["ok"],
    additionalProperties: true,
  };
}
