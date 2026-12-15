/**
 * Pure submission classification helpers.
 *
 * Detects commercial tool/app listing signals, MCP server submissions, and
 * missing tool review fields from submission payloads. Nothing here touches the
 * network — given the same fields the output is deterministic.
 *
 * The public surface (`submission-classification.js` /
 * `@heyclaude/registry/submission-classification`) re-exports everything below
 * so existing imports stay unchanged.
 */

export const TOOLS_LISTING_FLOW_URL = "https://heyclau.de/tools/submit";
export const TOOLS_CATEGORY = "tools";

const TOOL_LISTING_REVIEW_FIELDS = [
  ["websiteUrl", ["website_url", "websiteUrl"]],
  ["documentationUrl", ["docs_url", "documentationUrl"]],
  ["pricingModel", ["pricing_model", "pricingModel"]],
  ["disclosure", ["disclosure"]],
  ["applicationCategory", ["application_category", "applicationCategory"]],
  ["operatingSystem", ["operating_system", "operatingSystem"]],
];

function normalizeText(value) {
  return String(value ?? "").trim();
}

function lower(value) {
  return normalizeText(value).toLowerCase();
}

function fieldValue(fields = {}, aliases = []) {
  for (const alias of aliases) {
    const value = normalizeText(fields[alias]);
    if (value) return value;
  }
  return "";
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Collect commercial tool/app listing signals from structured fields and text.
 *
 * @param {Record<string, unknown>} [fields]
 * @param {unknown} [text]
 * @returns {string[]}
 */
export function toolListingSignals(fields = {}, text = "") {
  const body = lower(
    [
      text,
      fields.name,
      fields.title,
      fields.description,
      fields.card_description,
      fields.cardDescription,
      fields.tags,
      fields.pricing_model,
      fields.pricingModel,
      fields.disclosure,
      fields.website_url,
      fields.websiteUrl,
      fields.docs_url,
      fields.documentationUrl,
    ].join("\n"),
  );
  const signals = [];

  if (fieldValue(fields, ["website_url", "websiteUrl"])) {
    signals.push("website_url");
  }
  if (fieldValue(fields, ["pricing_model", "pricingModel"])) {
    signals.push("pricing_model");
  }
  if (fieldValue(fields, ["disclosure"])) {
    signals.push("disclosure");
  }

  const patterns = [
    ["hosted_app", /\bhosted\s+(app|application|product|service|platform)\b/i],
    ["desktop_app", /\b(desktop app|desktop application|native app)\b/i],
    ["web_app", /\b(web app|web application)\b/i],
    ["mobile_app", /\b(mobile app|mobile application)\b/i],
    [
      "runtime_app",
      /\b(local ai agent runtime|agentic ai runtime|ai runtime|runs on your machine)\b/i,
    ],
    ["product", /\b(product|commercial product|software product)\b/i],
    ["software", /\b(software|application)\b/i],
    ["saas", /\b(saas|software as a service)\b/i],
    ["service", /\b(service|platform|workspace|dashboard|interface)\b/i],
    [
      "subscription",
      /\b(subscription|pricing|paid plan|pro plan|free trial|free to try|no credit card)\b/i,
    ],
    ["features_page", /\b(features page|demo url|product url|website url)\b/i],
    ["placement", /\b(featured|sponsored|affiliate|preferred placement)\b/i],
  ];

  for (const [signal, pattern] of patterns) {
    if (pattern.test(body)) signals.push(signal);
  }

  return unique(signals);
}

/**
 * Detect MCP server submissions from fields and free text.
 *
 * @param {Record<string, unknown>} [fields]
 * @param {unknown} [text]
 * @returns {boolean}
 */
export function looksLikeMcpServerSubmission(fields = {}, text = "") {
  const body = lower(
    [
      text,
      fields.name,
      fields.title,
      fields.description,
      fields.card_description,
      fields.cardDescription,
      fields.install_command,
      fields.installCommand,
      fields.usage_snippet,
      fields.usageSnippet,
    ].join("\n"),
  );

  return (
    /\bmcp\s+(server|endpoint|tool|transport|config|configuration)\b/i.test(
      body,
    ) || /\bclaude\s+mcp\s+add\b/i.test(body)
  );
}

/**
 * Return true when a submission looks like a commercial tool/app listing.
 *
 * @param {Record<string, unknown>} [fields]
 * @param {unknown} [text]
 * @returns {boolean}
 */
export function looksLikeToolAppListing(fields = {}, text = "") {
  // Look at what is being submitted. Setup notes, URLs and examples often
  // mention subscriptions, products and dashboards used by the integration.
  const description = lower(fields.description || text);
  if (
    /\b(sponsorship options|(?:featured|sponsored|preferred) (?:listing|placement))\b/.test(
      description,
    ) ||
    lower(fields.disclosure) === "sponsored"
  )
    return true;

  const signals = toolListingSignals(fields, description);
  if (
    /\b(mcp|integration|connector|skill|hook|agent|slash command|guide|statusline|plugin)\b/.test(
      description,
    )
  )
    return false;
  if (
    /^(?:(?:a|an|our|the|this|paid|hosted|commercial|free|standalone|cloud|new|enterprise) )*(?:saas (?:platform|product|web app)|(?:web|desktop|mobile|native) (?:app|application)|software product)\b/.test(
      description,
    )
  )
    return true;
  if (
    lower(fields.category) === "mcp" &&
    looksLikeMcpServerSubmission(fields, text)
  ) {
    return false;
  }
  return (
    (signals.includes("website_url") && signals.includes("pricing_model")) ||
    signals.some((signal) =>
      [
        "desktop_app",
        "mobile_app",
        "runtime_app",
        "web_app",
        "features_page",
      ].includes(signal),
    )
  );
}

/**
 * Report tool listing review fields that are still absent from a payload.
 *
 * @param {Record<string, unknown>} [fields]
 * @returns {string[]}
 */
export function missingToolListingReviewFields(fields = {}) {
  const missing = [];
  for (const [label, aliases] of TOOL_LISTING_REVIEW_FIELDS) {
    if (!fieldValue(fields, aliases)) missing.push(label);
  }
  return missing;
}

/** @returns {string} */
export function toolListingRoutingMessage() {
  return `For standalone apps or featured placement, use the tools/app listing flow at ${TOOLS_LISTING_FLOW_URL}`;
}

/** @returns {string} */
export function toolListingApprovalMessage() {
  return `Standalone tools require maintainer approval. Use the tools/app listing flow at ${TOOLS_LISTING_FLOW_URL}. Standard review is free.`;
}
