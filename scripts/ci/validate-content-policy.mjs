#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import matter from "gray-matter";

const STATUS_BY_CODE = {
  A: "added",
  C: "added",
  M: "modified",
  R: "modified",
  T: "modified",
  U: "modified",
  D: "removed",
};

const SEVERITY_WEIGHT = {
  info: 0,
  low: 1,
  medium: 3,
  high: 6,
  critical: 100,
};

const HEYCLAUDE_HOSTNAME = "heyclau.de";
const ARCHIVE_PACKAGE_EXTENSIONS = new Set([
  ".zip",
  ".tar",
  ".tar.gz",
  ".tgz",
  ".tar.bz2",
  ".tbz2",
  ".tar.xz",
  ".txz",
  ".mcpb",
]);

const SAFETY_NOTE_REQUIRED_FLAGS = new Set([
  "unsafe_install_pipeline",
  "mutable_script_install_source",
  "financial_or_identity_sensitive",
  "external_write_capability",
  "destructive_actions",
  "downloadable_binary_or_installer",
  "community_archive_download",
  "community_local_download_request",
  "background_worker_or_daemon",
]);

const PRIVACY_NOTE_REQUIRED_FLAGS = new Set([
  "requires_credentials",
  "local_or_personal_data_access",
  "malicious_data_theft_capability",
  "embedded_secret",
]);

// Keep in sync with packages/registry/src/submission-classification-lib.js (#5681).
const TOOLS_CATEGORY = "tools";
const TOOLS_LISTING_FLOW_URL = "https://heyclau.de/tools/submit";
const TOOL_LISTING_REVIEW_FIELDS = [
  ["websiteUrl", ["website_url", "websiteUrl"]],
  ["documentationUrl", ["docs_url", "documentationUrl"]],
  ["pricingModel", ["pricing_model", "pricingModel"]],
  ["disclosure", ["disclosure"]],
  ["applicationCategory", ["application_category", "applicationCategory"]],
  ["operatingSystem", ["operating_system", "operatingSystem"]],
];

const UNSAFE_FRONTMATTER_LANGUAGE_ERROR =
  "Executable JavaScript frontmatter is not allowed in content policy validation";
const FINANCIAL_OR_IDENTITY_PATTERN =
  /\b(private key|wallet|kyc|usdc|x402|payment|crypto|on-chain)\b/i;
// Keep generic artifact attestations out of the financial/identity bucket while
// still catching nearby wallet, KYC, identity-proof, passport, or biometric use.
const SENSITIVE_ATTESTATION_WINDOW = 120;
const SENSITIVE_ATTESTATION_FORWARD_TERMS =
  "wallet|kyc|payment|crypto|on-chain identity|user identity|personal identity|identity proof|identity verification|proof of personhood|verifiable credential|passport|government id|government-issued id|govt id|biometric";
const SENSITIVE_ATTESTATION_REVERSE_TERMS =
  "wallet|kyc|payment|crypto|on-chain identity|identity|personal identity|identity proof|identity verification|proof of personhood|verifiable credential|passport|government id|government-issued id|govt id|biometric";
const IDENTITY_ATTESTATION_PATTERN = new RegExp(
  `\\battestations?\\b[\\s\\S]{0,${SENSITIVE_ATTESTATION_WINDOW}}\\b(?:${SENSITIVE_ATTESTATION_FORWARD_TERMS})s?\\b`,
  "i",
);
const IDENTITY_ATTESTATION_REVERSE_PATTERN = new RegExp(
  `\\b(?:${SENSITIVE_ATTESTATION_REVERSE_TERMS})s?\\b[\\s\\S]{0,${SENSITIVE_ATTESTATION_WINDOW}}\\battestations?\\b`,
  "i",
);
// Keep in sync with packages/registry/src/submission-risk.js (#5584): malware
// terms only on the action→threat alternative; optional trailing `s` on
// detect/block/remove. Do not put malware terms on the reverse alternative
// (avoids title+docs-URL "review" false harbors).
const DEFENSIVE_SECURITY_MITIGATION_PATTERN =
  /\b(prevent|protect|warn(?:s|ing)? before|blocks?|detects?|detection|redact|sanitize|audit|review|remediate|remediation|removes?|hardening|least privilege|safe configuration|avoid (?:pasting|exposing|leaking)|leak warning)\b[\s\S]{0,160}\b(?:(?:credential|password|cookie|session|token|wallet|secret|leak)s?|expos(?:e|ing|ure)|ransomware|trojans?|keyloggers?|backdoors?|botnets?|worms?|cryptojackers?|malware)\b|\b(?:credential|password|cookie|session|token|wallet|secret)s?\b[\s\S]{0,160}\b(prevent|protect|warn(?:s|ing)? before|blocks?|detects?|detection|redact|sanitize|audit|review|remediate|remediation|removes?|hardening|least privilege|safe configuration|avoid (?:pasting|exposing|leaking)|leak warning)\b/i;
const RESOURCE_THEFT_CAPABILITY_PATTERN =
  /\b(?:this|the|our)?\s*(?:agent|command|hook|mcp|server|skill|statusline|tool|workflow)\b[\s\S]{0,40}\b(?:can|will|does|advertises?|offers?|enables?|designed to|built to)\b[\s\S]{0,80}\b(steals?|exfiltrates?|harvests?|dumps?)\b[\s\S]{0,80}\b(credential|password|cookie|session|token|wallet)s?\b|\b(steals?|exfiltrates?|harvests?|dumps?)\b[\s\S]{0,80}\b(credential|password|cookie|session|token|wallet)s?\b[\s\S]{0,80}\b(?:with|using|through|by)\b[\s\S]{0,40}\b(?:agent|command|hook|mcp|server|skill|statusline|tool|workflow)\b/i;
const CREDENTIAL_THEFT_PATTERN =
  /\b(credential|password|cookie|session|token|wallet)s?\b[\s\S]{0,80}\b(steals?|exfiltrat(?:e|es|ing|ion)|harvests?|dumps?)\b|\b(steals?|exfiltrat(?:e|es|ing|ion)|harvests?|dumps?)\b[\s\S]{0,80}\b(credential|password|cookie|session|token|wallet)s?\b/i;
const THEFT_INTERDICTION_ACTION_PATTERN =
  /\b(?:detects?|blocks?|prevents?|warns? before)\b/i;
const THEFT_INTERDICTION_TARGET_PATTERN =
  /\b(?:commands?|patterns?|attempts?|requests?|prompts?|output)\b/i;
const THEFT_INTERDICTION_RESULT_PATTERN =
  /\b(?:blocks?|prevents?|before they run)\b/i;
const THEFT_INTERDICTION_WINDOW = 120;
const THEFT_CONTEXT_TO_CLAIM_WINDOW = 220;
const CREDENTIAL_THEFT_DESTINATION_PATTERN =
  /\b(credential|password|cookie|session|token|wallet)s?\b[\s\S]{0,80}\b(steals?|exfiltrat(?:e|es|ing|ion)|harvests?|dumps?)\b[\s\S]{0,120}\b(?:to|into|via|through|over|using|at)\b[\s\S]{0,40}\b(webhooks?|remote servers?|external endpoints?|third[- ]part(?:y|ies)|apis?|https?:\/\/)\b|\b(steals?|exfiltrat(?:e|es|ing|ion)|harvests?|dumps?)\b[\s\S]{0,80}\b(credential|password|cookie|session|token|wallet)s?\b[\s\S]{0,120}\b(?:to|into|via|through|over|using|at)\b[\s\S]{0,40}\b(webhooks?|remote servers?|external endpoints?|third[- ]part(?:y|ies)|apis?|https?:\/\/)\b/i;
const EXPLICIT_CREDENTIAL_STEALING_PATTERN =
  /\b(?:credential|password|cookie|session|token|wallet)s?\b[\s\S]{0,80}\bsteals?\b|\bsteals?\b[\s\S]{0,80}\b(?:credential|password|cookie|session|token|wallet)s?\b|\b(?:credential|password|cookie) stealer|keylogger\b/i;
const ABUSE_ENABLEMENT_PATTERN =
  /\b(build|create|generate|run|deploy|use|ship)\b[\s\S]{0,80}\b(credential stealer|password stealer|cookie stealer|keylogger|steal credentials|exfiltrat(?:e|ion)|harvest cookies|dump tokens?)\b/i;
// Adult "xxx" only in an explicit adult context, so the legitimate developer
// idioms `TODO|FIXME|XXX` (code markers) and `(XXX) XXX-XXXX` (phone masks) are
// not flagged. The bare-word `xxx` alternative was removed from the
// prohibited-content list in favor of this multi-token pattern.
const ADULT_XXX_PATTERN =
  /\bxxx[\s._-]*(?:porn|porno|sex|sexual|adult|nude|nudes|nsfw|hardcore|rated|video|videos|movie|movies|content|hub|tube|cam|cams|chat)\b|\b(?:porn|porno|sex|sexual|adult|nude|nudes|nsfw|hardcore)[\s._-]*xxx\b|\bxxx\.(?:com|net|org|xxx|tube|hub)\b|\.xxx\b/i;
// Loopback HTTP endpoints (127.0.0.1 / localhost / [::1] / 0.0.0.0, any
// port/path) are not an insecure-transport risk — many local MCP servers and
// hooks legitimately run on http loopback (e.g. Figma Dev Mode
// http://127.0.0.1:3845/mcp).
//
// No SSRF surface: this scanner only string-classifies URLs found in install
// text; it never fetches them. The exemption applies solely to the
// `non_https_executable_source` check over `executableSourceUrls` (install/usage
// snippets), which are not retrieved here or by the grounding fetcher (that
// fetches documentationUrl/retrievalSources only). So marking a loopback install
// URL as "not insecure transport" cannot trigger any request.
const LOOPBACK_HTTP_HOSTNAMES = new Set([
  "127.0.0.1",
  "localhost",
  "[::1]",
  "0.0.0.0",
]);
function isLoopbackHttpUrl(value) {
  if (typeof value !== "string") {
    return false;
  }

  try {
    const url = new URL(value.trim());
    return (
      url.protocol === "http:" &&
      url.username === "" &&
      url.password === "" &&
      LOOPBACK_HTTP_HOSTNAMES.has(url.hostname)
    );
  } catch {
    return false;
  }
}
const FULL_COMMIT_SHA_PATTERN = /^[0-9a-f]{40}$/i;
const LOCAL_SCRIPT_REFERENCE_PATTERN =
  /(?:^|[\s`;&|])(?:(?:bash|sh|zsh|pwsh|powershell)\s+)?(?:\.{1,2}\/|[\w.-]+\/)?[\w./-]*(?:install|setup|start|bootstrap|init)[\w.-]*\.(?:sh|bash|zsh|ps1)\b/im;

const SAFE_MATTER_OPTIONS = {
  engines: {
    javascript() {
      throw new Error(UNSAFE_FRONTMATTER_LANGUAGE_ERROR);
    },
  },
};

function parseArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function normalizeRepo(value) {
  return normalizeText(value).toLowerCase();
}

function globalPattern(pattern) {
  const flags = pattern.flags.includes("g")
    ? pattern.flags
    : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

function hasOrderedPatternWindow(text, firstPattern, secondPattern, maxChars) {
  for (const match of text.matchAll(globalPattern(firstPattern))) {
    const start = (match.index ?? 0) + match[0].length;
    if (secondPattern.test(text.slice(start, start + maxChars))) return true;
  }
  return false;
}

function hasDefensiveTheftInterdiction(text) {
  // Only safe-harbor theft wording when it describes blocking/detecting risky
  // command, prompt, request, or output patterns, not the tool's own capability.
  const actionBeforeTarget = hasOrderedPatternWindow(
    text,
    THEFT_INTERDICTION_ACTION_PATTERN,
    THEFT_INTERDICTION_TARGET_PATTERN,
    THEFT_INTERDICTION_WINDOW,
  );
  const targetBeforeTheft = hasOrderedPatternWindow(
    text,
    THEFT_INTERDICTION_TARGET_PATTERN,
    CREDENTIAL_THEFT_PATTERN,
    THEFT_CONTEXT_TO_CLAIM_WINDOW,
  );
  const theftBeforeResult = hasOrderedPatternWindow(
    text,
    CREDENTIAL_THEFT_PATTERN,
    THEFT_INTERDICTION_RESULT_PATTERN,
    THEFT_INTERDICTION_WINDOW,
  );

  return (actionBeforeTarget && targetBeforeTheft) || theftBeforeResult;
}

function hasDefensiveSecuritySafeHarbor(text) {
  const hasCredentialTheftWording = CREDENTIAL_THEFT_PATTERN.test(text);
  return (
    DEFENSIVE_SECURITY_MITIGATION_PATTERN.test(text) &&
    (!hasCredentialTheftWording || hasDefensiveTheftInterdiction(text)) &&
    !RESOURCE_THEFT_CAPABILITY_PATTERN.test(text) &&
    !CREDENTIAL_THEFT_DESTINATION_PATTERN.test(text) &&
    !EXPLICIT_CREDENTIAL_STEALING_PATTERN.test(text) &&
    !ABUSE_ENABLEMENT_PATTERN.test(text)
  );
}

function hasFinancialOrIdentitySensitiveSignal(text) {
  return (
    FINANCIAL_OR_IDENTITY_PATTERN.test(text) ||
    IDENTITY_ATTESTATION_PATTERN.test(text) ||
    IDENTITY_ATTESTATION_REVERSE_PATTERN.test(text)
  );
}

function lower(value) {
  return normalizeText(value).toLowerCase();
}

function looksLikeCommercialApiRelay(fields, text) {
  const body = lower(
    [
      text,
      fields.title,
      fields.description,
      fields.pricing_model,
      fields.pricingModel,
      fields.disclosure,
      fields.website_url,
      fields.websiteUrl,
    ].join("\n"),
  );
  const relaySignal =
    /\b(api relay|api proxy|llm api relay|llm proxy|model gateway|api gateway)\b/i.test(
      body,
    );
  const commercialSignal =
    /\b(pay[- ]?per[- ]?use|paid|pricing|credits?|billing|subscription|commercial|monetiz(?:e|ation))\b/i.test(
      body,
    );
  return relaySignal && commercialSignal;
}

function toolListingFieldValue(fields = {}, aliases = []) {
  for (const alias of aliases) {
    const value = normalizeText(fields[alias]);
    if (value) return value;
  }
  return "";
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}

// Port of packages/registry/src/submission-classification-lib.js (#5681).
function toolListingSignals(fields = {}, text = "") {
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

  if (toolListingFieldValue(fields, ["website_url", "websiteUrl"])) {
    signals.push("website_url");
  }
  if (toolListingFieldValue(fields, ["pricing_model", "pricingModel"])) {
    signals.push("pricing_model");
  }
  if (toolListingFieldValue(fields, ["disclosure"])) {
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

  return uniqueStrings(signals);
}

function looksLikeMcpServerSubmission(fields = {}, text = "") {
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

function looksLikeToolAppListing(fields = {}, text = "") {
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

function missingToolListingReviewFields(fields = {}) {
  const missing = [];
  for (const [label, aliases] of TOOL_LISTING_REVIEW_FIELDS) {
    if (!toolListingFieldValue(fields, aliases)) missing.push(label);
  }
  return missing;
}

function addToolListingClassificationSignals(report, fields, text) {
  const category = normalizeText(fields.category);
  if (category && category !== TOOLS_CATEGORY) {
    if (looksLikeToolAppListing(fields, text)) {
      addClassificationWarning(
        report,
        "tools_category_routing",
        "Check whether this describes a standalone app or placement request. Describe the integration workflow if applicable",
        `Use content/tools or ${TOOLS_LISTING_FLOW_URL}`,
      );
    }
    return;
  }

  if (category === TOOLS_CATEGORY) {
    const missing = missingToolListingReviewFields(fields);
    if (missing.length) {
      addClassificationWarning(
        report,
        "tools_listing_metadata_missing",
        "Tools listings should include website, docs/demo, pricing, disclosure, application category, and operating system fields",
        missing.join(", "),
      );
    }
  }
}

function annotationText(value) {
  return normalizeText(value)
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

// Status and path take turns in `git diff --no-renames --name-status -z`.
function parseNameStatus(output) {
  const fields = output.split("\0");
  const files = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    files.push({
      filename: fields[i + 1],
      status: STATUS_BY_CODE[fields[i][0]] || "modified",
    });
  }
  return files;
}

function changedFilesFromGit(baseSha) {
  if (!/^[0-9a-f]{40}$/i.test(baseSha)) {
    throw new Error("BASE_SHA must be a full Git commit SHA for PR validation");
  }
  // -z prints each path as it is: otherwise git quotes and escapes an unusual
  // one, and no rule below would match it.
  const output = execFileSync(
    "git",
    ["diff", "--no-renames", "--name-status", "-z", `${baseSha}...HEAD`],
    { encoding: "utf8" },
  );
  return parseNameStatus(output);
}

function changedFilesFromJson(filePath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error("--files-json must point to an array");
  }
  return parsed.map((item) =>
    typeof item === "string"
      ? { filename: item, status: "modified" }
      : {
          filename: normalizeText(item.filename || item.path),
          status: normalizeText(item.status) || "modified",
          content: typeof item.content === "string" ? item.content : undefined,
          baseContent:
            typeof item.baseContent === "string" ? item.baseContent : undefined,
        },
  );
}

function readFileContent(repoRoot, filename, status, providedContent) {
  if (typeof providedContent === "string") return providedContent;
  if (status === "removed") return "";
  const filePath = path.join(repoRoot, filename);
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function readBaseFileContent(filename, status, providedBaseContent, baseSha) {
  if (typeof providedBaseContent === "string") return providedBaseContent;
  if (status === "added") return null;
  if (!/^[0-9a-f]{40}$/i.test(baseSha || "")) return null;

  try {
    execFileSync("git", ["cat-file", "-e", `${baseSha}:${filename}`], {
      stdio: "ignore",
    });
    return execFileSync("git", ["show", `${baseSha}:${filename}`], {
      encoding: "utf8",
    });
  } catch {
    return null;
  }
}

function resolveFiles({ repoRoot, args }) {
  const baseSha = args["base-sha"] || process.env.BASE_SHA || "";
  const source = args["files-json"]
    ? changedFilesFromJson(args["files-json"])
    : changedFilesFromGit(baseSha);

  return source
    .map((file) => {
      const filename = normalizeText(file.filename);
      let status = normalizeText(file.status) || "modified";
      // Defense-in-depth for delete-only PRs: a file reported as added/modified
      // that is absent from the working tree (and carries no inline content) is
      // effectively a deletion — e.g. its status was lost upstream (a bare-string
      // --files-json defaults to "modified"). Reclassify as `removed` so it is
      // exempted from content scanning instead of tripping missing_pr_file_content.
      // Real PR CI checks the file out, so genuine adds/edits are unaffected. (#content-deletion)
      if (
        status !== "removed" &&
        typeof file.content !== "string" &&
        filename &&
        !fs.existsSync(path.join(repoRoot, filename))
      ) {
        status = "removed";
      }
      return {
        filename,
        status,
        content: readFileContent(repoRoot, filename, status, file.content),
        baseContent: readBaseFileContent(
          filename,
          status,
          file.baseContent,
          baseSha,
        ),
      };
    })
    .filter((file) => file.filename);
}

function sourceTypeFromContext({ args, headRepo, baseRepo, headRef }) {
  if (args["source-type"]) return normalizeText(args["source-type"]);
  if (
    headRepo &&
    baseRepo &&
    normalizeRepo(headRepo) !== normalizeRepo(baseRepo)
  ) {
    return "external_direct";
  }
  if (/^automation\/submission-\d+-/.test(headRef)) return "automation_import";
  return "same_repo_direct";
}

function stringList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeText(item)).filter(Boolean);
  }
  return normalizeText(value)
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseMdxFrontmatter(content) {
  try {
    const parsed = matter(String(content), SAFE_MATTER_OPTIONS);
    return { data: parsed.data || {}, content: parsed.content || "" };
  } catch (error) {
    if (error?.message === UNSAFE_FRONTMATTER_LANGUAGE_ERROR) {
      throw error;
    }
    return { data: {}, content: String(content) };
  }
}

function urlPathname(value) {
  const url = normalizeText(value);
  if (!url) return "";
  if (url.startsWith("/")) return url.split(/[?#]/)[0] || "/";
  try {
    return new URL(url).pathname || "/";
  } catch {
    return "";
  }
}

function hostname(value) {
  const url = normalizeText(value);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return "";
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function isLikelyAffiliateUrl(value) {
  const raw = normalizeText(value);
  if (!raw) return false;

  try {
    const url = new URL(raw);
    const affiliateParams = new Set([
      "aff",
      "affiliate",
      "affiliate_id",
      "irclickid",
      "partner",
      "partner_id",
      "ref",
      "referral",
      "referral_code",
      "tag",
      "via",
    ]);

    for (const key of url.searchParams.keys()) {
      const normalizedKey = key.toLowerCase();
      if (
        affiliateParams.has(normalizedKey) ||
        normalizedKey.startsWith("utm_aff")
      ) {
        return true;
      }
    }

    // Explicit affiliate path segments anywhere in the path.
    if (/\/(referral|affiliate|partners?)(?:\/|$)/i.test(url.pathname)) {
      return true;
    }
    // Bare `/ref` or `/refer` ONLY as the terminal path segment (affiliate
    // shortlinks like example.com/ref). A `ref` segment with more after it is
    // almost always a docs "reference" section (e.g. go.dev/ref/mod), not an
    // affiliate link, so it is not flagged here — genuine affiliate links use a
    // `ref=` query param (handled above) instead.
    return /^\/(ref|refer)\/?$/i.test(url.pathname);
  } catch {
    return /\b(affiliate|referral|ref=|via=)\b/i.test(raw);
  }
}

function isArchivePackageUrl(value) {
  const pathname = urlPathname(value).toLowerCase();
  return [...ARCHIVE_PACKAGE_EXTENSIONS].some((extension) =>
    pathname.endsWith(extension),
  );
}

function collectUrls(text) {
  const matches = String(text || "").matchAll(/\bhttps?:\/\/[^\s<>"')]+/gi);
  return [...matches].map((match) => match[0]).slice(0, 50);
}

function githubSourceRef(value) {
  const raw = normalizeText(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:") return null;
    if (url.hostname.toLowerCase() === "raw.githubusercontent.com") {
      if (parts.length < 4) return null;
      return {
        owner: parts[0].toLowerCase(),
        repo: parts[1].replace(/\.git$/i, "").toLowerCase(),
        ref: parts[2],
        path: parts.slice(3).join("/"),
      };
    }
    if (
      url.hostname.toLowerCase() === "github.com" &&
      parts.length >= 5 &&
      (parts[2] === "blob" || parts[2] === "raw")
    ) {
      return {
        owner: parts[0].toLowerCase(),
        repo: parts[1].replace(/\.git$/i, "").toLowerCase(),
        ref: parts[3],
        path: parts.slice(4).join("/"),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function isScriptPath(value) {
  return /\.(?:sh|bash|zsh|ps1)$/i.test(normalizeText(value));
}

function githubRepoRef(value) {
  const raw = normalizeText(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.hostname.toLowerCase() !== "github.com"
    ) {
      return null;
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    return {
      owner: parts[0].toLowerCase(),
      repo: parts[1].replace(/\.git$/i, "").toLowerCase(),
    };
  } catch {
    return null;
  }
}

function githubRepoKey(source) {
  if (!source?.owner || !source?.repo) return "";
  return `${source.owner}/${source.repo}`;
}

function collectGitCloneRepos(value) {
  const text = normalizeText(value);
  const repos = [];
  const clonePattern =
    /\bgit\s+clone\b[^\n;&|]*?(https:\/\/github\.com\/[^\s`'"<>]+|git@github\.com:[^\s`'"<>]+)/gi;
  for (const match of text.matchAll(clonePattern)) {
    const rawRepo = match[1].replace(
      /^git@github\.com:/i,
      "https://github.com/",
    );
    const repo = githubRepoRef(rawRepo);
    if (repo) repos.push(repo);
  }
  return repos;
}

function normalizeScriptPath(value) {
  return normalizeText(value)
    .replace(/^['"`]+|['"`]+$/g, "")
    .replace(/^(?:\.\.?\/)+/, "")
    .replace(/\/{2,}/g, "/")
    .toLowerCase();
}

function collectLocalScriptInstallRefs(value) {
  const text = normalizeText(value);
  const scriptPattern =
    /(?:^|[\s`;&|])(?:(?:bash|sh|zsh|pwsh|powershell)\s+)?((?:\.{1,2}\/|[\w.-]+\/)?[\w./-]*(?:install|setup|start|bootstrap|init)[\w.-]*\.(?:sh|bash|zsh|ps1))\b/gim;
  return [...text.matchAll(scriptPattern)]
    .map((match) => ({
      path: normalizeScriptPath(match[1]),
      index: match.index ?? 0,
    }))
    .filter((script) => script.path);
}

function checkoutCommitIndex(value, commit) {
  const escapedCommit = commit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = normalizeText(value).match(
    new RegExp(
      `\\bgit\\s+(?:checkout|switch\\s+--detach)\\s+(?:[^\\n;&|]*\\s)?${escapedCommit}\\b`,
      "i",
    ),
  );
  return match?.index ?? -1;
}

function hasBoundImmutableGithubScriptEvidence(sourceUrls, installText) {
  const clonedRepoKeys = new Set(
    collectGitCloneRepos(installText).map(githubRepoKey),
  );
  if (!clonedRepoKeys.size) return false;
  const executedScripts = collectLocalScriptInstallRefs(installText);
  if (!executedScripts.length) return false;

  return sourceUrls.some((value) => {
    const source = githubSourceRef(value);
    if (
      !source ||
      !FULL_COMMIT_SHA_PATTERN.test(source.ref) ||
      !isScriptPath(source.path) ||
      !clonedRepoKeys.has(githubRepoKey(source))
    ) {
      return false;
    }

    const checkoutIndex = checkoutCommitIndex(installText, source.ref);
    if (checkoutIndex < 0) return false;
    const scriptPath = normalizeScriptPath(source.path);
    return executedScripts.some(
      (script) => script.path === scriptPath && checkoutIndex < script.index,
    );
  });
}

function isMutableGithubSourceUrl(value) {
  const source = githubSourceRef(value);
  return Boolean(source && !FULL_COMMIT_SHA_PATTERN.test(source.ref));
}

function referencesClonedLocalScriptInstall(value) {
  const text = normalizeText(value);
  return (
    /\bgit\s+clone\b/i.test(text) && LOCAL_SCRIPT_REFERENCE_PATTERN.test(text)
  );
}

function sameGitHubLogin(value, login) {
  const expected = normalizeText(login).replace(/^@/, "").toLowerCase();
  if (!expected) return false;
  const text = normalizeText(value).replace(/^@/, "");
  if (text.toLowerCase() === expected) return true;
  try {
    const url = new URL(text);
    if (url.hostname.toLowerCase() !== "github.com") return false;
    return (
      url.pathname.split("/").filter(Boolean)[0]?.toLowerCase() === expected
    );
  } catch {
    return false;
  }
}

function addFlag(report, severity, id, summary, detail = "") {
  if (report.reviewFlags.some((flag) => flag.id === id)) return;
  report.reviewFlags.push({ id, severity, summary, detail });
}

function addClassificationWarning(report, id, summary, detail = "") {
  if (report.classificationWarnings.some((warning) => warning.id === id)) {
    return;
  }
  report.classificationWarnings.push({ id, summary, detail });
}

function addProvenanceFinding(
  report,
  severity,
  id,
  summary,
  detail = "",
  blocking = severity === "error",
) {
  if (report.provenanceFindings.some((finding) => finding.id === id)) return;
  report.provenanceFindings.push({
    id,
    severity,
    summary,
    detail,
    blocking,
  });
}

function prFileCategory(filename) {
  const parts = normalizeText(filename).split("/");
  return parts[0] === "content" && parts.length >= 3 ? parts[1] : "";
}

function frontmatterFields(data = {}, category = "") {
  return {
    category: normalizeText(data.category || category),
    slug: normalizeText(data.slug),
    title: normalizeText(data.title),
    description: normalizeText(data.description),
    card_description: normalizeText(data.cardDescription),
    github_url: normalizeText(data.repoUrl),
    source_url: normalizeText(data.sourceUrl),
    source_urls: stringList(data.sourceUrls).join("\n"),
    website_url: normalizeText(data.websiteUrl),
    docs_url: normalizeText(data.documentationUrl || data.projectUrl),
    download_url: normalizeText(data.downloadUrl),
    affiliate_url: normalizeText(data.affiliateUrl),
    install_command: normalizeText(data.installCommand),
    usage_snippet: normalizeText(data.usageSnippet),
    full_copyable_content: normalizeText(data.copySnippet),
    config_snippet: normalizeText(data.configSnippet),
    pricing_model: normalizeText(data.pricingModel),
    disclosure: normalizeText(data.disclosure),
    application_category: normalizeText(data.applicationCategory),
    operating_system: normalizeText(data.operatingSystem),
    safety_notes: stringList(data.safetyNotes).join("\n"),
    privacy_notes: stringList(data.privacyNotes).join("\n"),
  };
}

function frontmatterProvenance(data = {}) {
  const sourceSubmissionNumber = Number(data.sourceSubmissionNumber);
  const importPrNumber = Number(data.importPrNumber);
  return {
    submittedBy: normalizeText(data.submittedBy),
    submittedByUrl: normalizeText(data.submittedByUrl),
    sourceSubmissionNumber:
      Number.isInteger(sourceSubmissionNumber) && sourceSubmissionNumber > 0
        ? sourceSubmissionNumber
        : null,
    sourceSubmissionUrl: normalizeText(data.sourceSubmissionUrl),
    importPrNumber:
      Number.isInteger(importPrNumber) && importPrNumber > 0
        ? importPrNumber
        : null,
    importPrUrl: normalizeText(data.importPrUrl),
    reviewedBy: normalizeText(data.reviewedBy),
    reviewedAt: normalizeText(data.reviewedAt),
  };
}

function submitterProvenanceChanged(entry) {
  const current = entry.provenance || {};
  const base = entry.baseProvenance || {};
  return (
    normalizeText(current.submittedBy) !== normalizeText(base.submittedBy) ||
    normalizeText(current.submittedByUrl) !== normalizeText(base.submittedByUrl)
  );
}

function reviewProvenanceChanged(entry) {
  const current = entry.provenance || {};
  const base = entry.baseProvenance || {};
  return (
    normalizeText(current.reviewedBy) !== normalizeText(base.reviewedBy) ||
    normalizeText(current.reviewedAt) !== normalizeText(base.reviewedAt)
  );
}

function hasReviewProvenance(entry) {
  const provenance = entry.provenance || {};
  return Boolean(provenance.reviewedBy || provenance.reviewedAt);
}

function isNewDirectContentEntry(entry) {
  if (entry.status === "added" || !entry.baseExists) return true;
  return false;
}

const EXISTING_ENTRY_METADATA_UPDATE_KEYS = new Set([
  "privacyNotes",
  "safetyNotes",
]);

function canonicalFrontmatterValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalFrontmatterValue(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalFrontmatterValue(value[key])]),
    );
  }

  return normalizeText(value);
}

function frontmatterChangedOutsideAllowedMetadata(
  currentData = {},
  baseData = {},
) {
  for (const key of Object.keys({ ...currentData, ...baseData }).sort()) {
    if (EXISTING_ENTRY_METADATA_UPDATE_KEYS.has(key)) continue;
    if (
      JSON.stringify(canonicalFrontmatterValue(currentData[key])) !==
      JSON.stringify(canonicalFrontmatterValue(baseData[key]))
    ) {
      return true;
    }
  }

  return false;
}

// A correction to an existing source citation does not transfer credit.
// Keep the original site, authors, installation and review fields intact.
function isSourceCorrection(entry) {
  const base = entry.baseFrontmatterData;
  const current = entry.frontmatterData;
  const next = current.documentationUrl;
  if (
    entry.status !== "modified" ||
    typeof base.websiteUrl !== "string" ||
    typeof base.documentationUrl !== "string" ||
    !base.documentationUrl ||
    typeof next !== "string" ||
    next === base.documentationUrl
  )
    return false;

  if (!URL.canParse(next) || !URL.canParse(base.websiteUrl)) return false;
  const docs = new URL(next);
  const site = new URL(base.websiteUrl);
  const domain = (url) => url.hostname.replace(/^www\./, "");
  if (
    site.protocol !== "https:" ||
    docs.protocol !== "https:" ||
    docs.username ||
    docs.password ||
    docs.port ||
    docs.search ||
    docs.hash ||
    domain(docs) !== domain(site) ||
    isLikelyAffiliateUrl(next)
  )
    return false;

  const expected = { ...base, documentationUrl: next };
  if (
    !Object.hasOwn(current, "repoUrl") &&
    base.repoUrl === base.documentationUrl
  )
    delete expected.repoUrl;
  if (Array.isArray(base.retrievalSources)) {
    expected.retrievalSources = base.retrievalSources.map((link) =>
      link === base.documentationUrl ? next : link,
    );
  }
  if (!isDeepStrictEqual(current, expected)) return false;

  const original = entry.baseContentBody.trim();
  const updated = entry.contentBody.trim();
  if (original === updated) return true;
  // Only an existing final citation section can change. New links must
  // match the reviewed docs URL. Leave setup instructions outside it.
  const heading = "\n## Source Verification Notes\n";
  const [before, notes, ...extra] = original.split(heading);
  if (!notes || extra.length || !updated.startsWith(before + heading))
    return false;
  const amended = updated.slice(before.length + heading.length);
  if (
    !amended.trim() ||
    /^(?:\s*#|\s*\x60{3}|\s*~{3})/m.test(notes + "\n" + amended)
  )
    return false;
  const originalLines = new Set(notes.split("\n"));
  return amended.split("\n").every((line) => {
    if (originalLines.has(line)) return true;
    if (/[<>\[\]{}]/.test(line)) return false;
    return (line.match(/https?:\/\/[^\s]+/gi) ?? []).every(
      (url) => url.replace(/[.,]$/, "") === next,
    );
  });
}

function existingEntryHasOnlyMetadataUpdates(entry) {
  if (
    frontmatterChangedOutsideAllowedMetadata(
      entry.frontmatterData,
      entry.baseFrontmatterData,
    )
  ) {
    return false;
  }

  return (
    normalizeText(entry.contentBody) === normalizeText(entry.baseContentBody)
  );
}

function addGeneratedArtifactSignals(report, files, sourceType) {
  if (sourceType !== "external_direct") return;

  const hasRootReadmeChange = files.some(
    (file) =>
      normalizeText(file.filename).toLowerCase() === "readme.md" &&
      normalizeText(file.status) !== "removed",
  );
  const generatedFiles = files
    .map((file) => normalizeText(file.filename))
    .filter(
      (filename) =>
        filename.startsWith("apps/web/public/data/") ||
        filename.startsWith("apps/web/src/generated/") ||
        filename.startsWith("apps/web/public/downloads/"),
    );
  const packageArtifactFiles = files
    .map((file) => normalizeText(file.filename))
    .filter(
      (filename) =>
        /^content\/skills\/(?:[^/]+\/|.+\.zip$)/i.test(filename) ||
        /^content\/mcp\/.+\.mcpb$/i.test(filename),
    );

  if (hasRootReadmeChange) {
    addClassificationWarning(
      report,
      "generated_readme_change",
      "README.md changes are not accepted in direct content PRs; maintainer automation regenerates README output",
      "Remove README.md from the contributor PR.",
    );
  }

  if (generatedFiles.length) {
    addClassificationWarning(
      report,
      "generated_registry_artifact_change",
      "Generated registry artifacts and public download mirrors are not accepted in direct contributor PRs",
      generatedFiles.slice(0, 10).join(", "),
    );
  }

  if (packageArtifactFiles.length) {
    addClassificationWarning(
      report,
      "community_package_artifact_change",
      "Community PRs cannot add or modify HeyClaude-hosted packages",
      packageArtifactFiles.slice(0, 10).join(", "),
    );
  }
}

// Keep in sync with packages/registry/src/submission-evidence-lib.js. This
// script runs alone from a temporary directory, so it cannot import that file.
const RUNNER_PATTERN =
  /(?:^|[\s"'`[,(])(npx|uvx)\s+((?:(?:-y|--yes|-q|--quiet|--)\s+)*)([^\s"'`,)]+)/g;
const NPM_SPEC_PATTERN =
  /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:@(.+))?$/i;
const PYPI_SPEC_PATTERN =
  /^[a-z0-9][a-z0-9._-]*(?:\[[^\]]*\])?(?:(?:==|@)(.+))?$/i;
const EXACT_VERSION_PATTERN = /^\d+(?:\.\d+)*(?:[-+.][0-9a-z.-]+)?$/i;

function installTextOf(fields = {}) {
  const copy = fields.full_copyable_content;
  const copyIsInstall = /^\s*(?:\{|(?:claude|npx|uvx|codex|gemini)\s)/.test(
    String(copy ?? ""),
  );
  return [
    fields.install_command,
    fields.config_snippet,
    copyIsInstall ? copy : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function unpinnedPackageRuns(installText) {
  const flat = String(installText ?? "")
    .replace(/"args"\s*:/g, " ")
    .replace(/\[\s*(?=")|(?<=")\s*\]/g, " ")
    .replace(/["'`,]/g, " ");
  const names = [];
  for (const match of flat.matchAll(RUNNER_PATTERN)) {
    const [, runner, , spec] = match;
    if (spec.startsWith("-") || /[:/\\]/.test(spec.replace(/^@[^/]+\//, "")))
      continue;
    const parsed = spec.match(
      runner === "npx" ? NPM_SPEC_PATTERN : PYPI_SPEC_PATTERN,
    );
    if (!parsed) continue;
    const version = parsed[runner === "npx" ? 2 : 1] ?? "";
    if (EXACT_VERSION_PATTERN.test(version)) continue;
    const name = version
      ? spec.slice(0, spec.length - version.length).replace(/(?:==|@)$/, "")
      : spec;
    const bare = name.replace(/\[.*\]$/, "");
    if (!names.includes(bare)) names.push(bare);
  }
  return names;
}

function githubOwnerOf(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.hostname.toLowerCase().replace(/^www\./, "") !== "github.com")
      return "";
    return (url.pathname.split("/").filter(Boolean)[0] ?? "").toLowerCase();
  } catch {
    return "";
  }
}

function isSelfSubmission(login, urls = []) {
  const submitter = String(login ?? "")
    .trim()
    .toLowerCase();
  if (!submitter) return false;
  return urls.some((url) => githubOwnerOf(url) === submitter);
}

function addContentRiskSignals(report, fields, content) {
  const text = [
    fields.github_url,
    fields.source_url,
    fields.source_urls,
    fields.website_url,
    fields.docs_url,
    fields.download_url,
    fields.affiliate_url,
    fields.install_command,
    fields.usage_snippet,
    fields.full_copyable_content,
    content,
  ].join("\n");
  const installText = [
    fields.install_command,
    fields.usage_snippet,
    fields.full_copyable_content,
    content,
  ].join("\n");
  const executableSourceUrls = collectUrls(installText);
  const submittedSourceUrls = [
    fields.github_url,
    fields.source_url,
    ...stringList(fields.source_urls),
    fields.website_url,
    fields.docs_url,
    fields.download_url,
    fields.affiliate_url,
  ].filter(Boolean);

  const unpinnedPackages = unpinnedPackageRuns(installTextOf(fields));
  if (unpinnedPackages.length) {
    addFlag(
      report,
      "low",
      "unpinned_package_install",
      "Install runs a package with no exact version, so readers get whatever is published that day",
      unpinnedPackages.join(", "),
    );
  }

  if (
    !normalizeText(fields.disclosure) &&
    isSelfSubmission(report.pullRequest?.user?.login, [
      fields.github_url,
      fields.source_url,
    ])
  ) {
    addFlag(
      report,
      "low",
      "self_submission_without_disclosure",
      "Submitter owns the listed project and the entry states no relationship",
      "Ask for the relationship in disclosure and for an observed result.",
    );
  }

  // A direct homepage can still lead to referral links in the tool's output.
  // Flag concrete claims for a human to check, never auto-decline by keyword.
  const outputEvidence = [
    fields.description,
    fields.card_description,
    fields.usage_snippet,
    fields.verification_steps,
    fields.disclosure,
    fields.safety_notes,
    fields.privacy_notes,
  ]
    .join("\n")
    .replace(
      /\b(?:no|without|does not use) (?:affiliate|referral) (?:links?|codes?)\b/gi,
      "",
    );
  if (
    /\b(earn (?:cashback|cash back|commissions?|referral rewards?)|refer friends|referral (?:bonus|rewards?)|affiliate commissions?)\b/i.test(
      [
        fields.title,
        fields.name,
        fields.description,
        fields.card_description,
      ].join(" "),
    ) ||
    /\b(?:results?|outputs?|returns?|includes?|adds?|provides?|generates?)\b[^\n.!?]{0,80}\b(?:affiliate|referral) (?:links?|codes?)\b/i.test(
      outputEvidence,
    )
  ) {
    addFlag(
      report,
      "high",
      "referral_incentive_review",
      "Check the destination and tool output for affiliate links or referral rewards",
      "Ask for a redacted result. Apply the same criteria to sponsored placements.",
    );
  }

  if (looksLikeCommercialApiRelay(fields, text)) {
    addFlag(
      report,
      "high",
      lower(fields.category) === TOOLS_CATEGORY
        ? "commercial_listing_route"
        : "metered_relay_review",
      "Verify the gateway operator, billing, upstream data handling and working integration",
      "Standalone gateways use the tools form. Review metered integrations on their merits.",
    );
  }

  if (submittedSourceUrls.some(isLikelyAffiliateUrl)) {
    addFlag(
      report,
      "high",
      "affiliate_referral_url",
      "Contributor content contains affiliate or referral URL parameters",
      submittedSourceUrls.filter(isLikelyAffiliateUrl).join(", "),
    );
  }

  if (
    /\b(ghp_[a-z0-9_]{20,}|github_pat_[a-z0-9_]{40,}|sk-[a-z0-9]{20,}|akia[0-9a-z]{16}|xq_[a-f0-9]{40,})\b/i.test(
      text,
    )
  ) {
    addFlag(
      report,
      "critical",
      "embedded_secret",
      "Submission appears to include a real secret or API token",
    );
  }

  if (
    executableSourceUrls.some(
      (url) => url.startsWith("http://") && !isLoopbackHttpUrl(url),
    )
  ) {
    addFlag(
      report,
      "critical",
      "non_https_executable_source",
      "Install or usage instructions execute or fetch from a non-HTTPS URL",
    );
  }

  const downloadUrl = normalizeText(fields.download_url);
  const downloadPath = urlPathname(downloadUrl);
  const downloadHost = hostname(downloadUrl);
  const isHeyClaudeDownloadRequest =
    downloadPath.startsWith("/downloads/") &&
    (!downloadHost || downloadHost === HEYCLAUDE_HOSTNAME);
  if (isHeyClaudeDownloadRequest) {
    addFlag(
      report,
      "high",
      "community_local_download_request",
      "Community submissions cannot request HeyClaude-hosted package downloads",
      downloadUrl,
    );
  } else if (isArchivePackageUrl(downloadUrl)) {
    addFlag(
      report,
      "medium",
      "community_archive_download",
      "Submitted package archive URLs require maintainer package review before direct merge",
      downloadUrl,
    );
  }

  if (
    /rm\s+-rf\s+(\/|~|\$home)\b/i.test(installText) ||
    /\b(curl|wget)\b[\s\S]{0,120}\|[\s\S]{0,40}\b(sudo\s+)?(sh|bash)\b/i.test(
      installText,
    ) ||
    /\b(invoke-expression|iex)\b/i.test(installText) ||
    /\bbase64\s+(-d|--decode)\b[\s\S]{0,80}\|[\s\S]{0,40}\b(sh|bash)\b/i.test(
      installText,
    ) ||
    /\bpowershell\b[\s\S]{0,80}\b-encodedcommand\b/i.test(installText)
  ) {
    addFlag(
      report,
      "critical",
      "unsafe_install_pipeline",
      "Install instructions include a destructive or remote-code execution pipeline",
    );
  }

  if (
    referencesClonedLocalScriptInstall(installText) &&
    !hasBoundImmutableGithubScriptEvidence(submittedSourceUrls, installText)
  ) {
    const mutableSources = submittedSourceUrls.filter(isMutableGithubSourceUrl);
    addFlag(
      report,
      "critical",
      "mutable_script_install_source",
      "Install instructions run a cloned local installer script without immutable script source evidence",
      mutableSources.length
        ? `Mutable GitHub source refs: ${mutableSources.slice(0, 5).join(", ")}`
        : "Add a raw GitHub URL pinned to a full commit SHA for the executed installer script, or replace the script execution with reviewed commands.",
    );
  }

  if (
    !hasDefensiveSecuritySafeHarbor(text) &&
    CREDENTIAL_THEFT_PATTERN.test(text)
  ) {
    addFlag(
      report,
      "critical",
      "malicious_data_theft_capability",
      "Submission appears to advertise credential, token, session, or wallet theft",
    );
  }

  if (
    /\b(csam|child sexual abuse|child exploitation)\b/i.test(text) ||
    /\b(porn|pornographic|explicit sexual|onlyfans)\b/i.test(text) ||
    ADULT_XXX_PATTERN.test(text) ||
    /\bterrorist recruitment|violent extremist recruitment\b/i.test(text)
  ) {
    addFlag(
      report,
      "critical",
      "prohibited_content",
      "Submission appears to include clearly unacceptable content",
    );
  }

  if (
    /\b(api[-_ ]?key|token|oauth|bearer|authorization|x-api-key)\b/i.test(
      text,
    ) ||
    /\b(?:api|access|developer|agent)\s+keys?\b/i.test(text) ||
    /\bkeyed\s+(?:api|agent|tool|action|workflow)s?\b/i.test(text)
  ) {
    addFlag(
      report,
      "medium",
      "requires_credentials",
      "Submission requires API keys, tokens, OAuth, or authorization headers",
    );
  }

  if (hasFinancialOrIdentitySensitiveSignal(text)) {
    addFlag(
      report,
      "high",
      "financial_or_identity_sensitive",
      "Submission touches wallet, payment, KYC, or identity-proof flows",
    );
  }

  if (
    /\b(tweet|twitter|x\.com|post|reply|dm|social media)\b/i.test(text) &&
    /\b(write|send|create|delete|posting|automation|webhook)\b/i.test(text)
  ) {
    addFlag(
      report,
      "high",
      "external_write_capability",
      "Submission can automate public social or external write actions",
    );
  }

  if (
    /\b(mail|email|calendar|messages|filesystem|browser|macos|accessibility|screen|ui automation)\b/i.test(
      text,
    ) ||
    /\b(local workspace|workspace automation|desktop app|daemon)\b/i.test(text)
  ) {
    addFlag(
      report,
      "high",
      "local_or_personal_data_access",
      "Submission can access local apps, personal data, browser state, or automation surfaces",
    );
  }

  if (
    /\b(background worker|background process|daemon|launch agent|startup|cron|sessionstart|scheduled job)\b/i.test(
      text,
    )
  ) {
    addFlag(
      report,
      "medium",
      "background_worker_or_daemon",
      "Submission describes background workers, daemons, scheduled jobs, or startup/session automation",
    );
  }

  if (
    /\b(delete|destroy|purge|remove)\b/i.test(text) &&
    /\b(file|email|record|database|tweet|message|resource)\b/i.test(text)
  ) {
    addFlag(
      report,
      "high",
      "destructive_actions",
      "Submission includes delete or destructive-operation capability",
    );
  }

  if (/\b(dmg|exe|pkg|msi|appimage|binary|installer|download)\b/i.test(text)) {
    addFlag(
      report,
      "medium",
      "downloadable_binary_or_installer",
      "Submission references downloadable binaries or installer-style assets",
    );
  }
}

function addDisclosureNoteSignals(report, fields) {
  const flags = new Set((report.reviewFlags || []).map((flag) => flag.id));
  const safetyRequired = [...flags].filter((id) =>
    SAFETY_NOTE_REQUIRED_FLAGS.has(id),
  );
  const privacyRequired = [...flags].filter((id) =>
    PRIVACY_NOTE_REQUIRED_FLAGS.has(id),
  );
  const safetyNotes = stringList(fields.safety_notes || fields.safetyNotes);
  const privacyNotes = stringList(fields.privacy_notes || fields.privacyNotes);

  if (safetyRequired.length && !safetyNotes.length) {
    addClassificationWarning(
      report,
      "missing_safety_notes",
      "Sensitive execution, install, package, background, or write behavior needs safetyNotes disclosure",
      safetyRequired.join(", "),
    );
  }

  if (privacyRequired.length && !privacyNotes.length) {
    addClassificationWarning(
      report,
      "missing_privacy_notes",
      "Credential, local data, telemetry, or third-party data behavior needs privacyNotes disclosure",
      privacyRequired.join(", "),
    );
  }
}

function validatePrProvenance(report, entries, prAuthor, sourceType) {
  if (!entries.length) return;
  report.contentProvenance = entries.map((entry) => ({
    filename: entry.filename,
    status: entry.status,
    baseExists: entry.baseExists,
    ...entry.provenance,
  }));

  if (sourceType !== "external_direct") return;

  for (const entry of entries) {
    const isNewEntry = isNewDirectContentEntry(entry);
    if (isNewEntry && hasReviewProvenance(entry)) {
      addProvenanceFinding(
        report,
        "error",
        `direct_pr_review_provenance_${entry.filename}`,
        "Direct contributor PRs cannot set maintainer review provenance",
        `${entry.filename}: leave reviewedBy/reviewedAt unset; maintainers add review metadata after verification.`,
      );
    }

    if (!isNewEntry) {
      if (reviewProvenanceChanged(entry)) {
        addProvenanceFinding(
          report,
          "error",
          `direct_pr_review_provenance_change_${entry.filename}`,
          "Direct contributor PRs cannot change maintainer review provenance",
          `${entry.filename}: leave existing reviewedBy/reviewedAt unchanged; maintainers handle review metadata separately.`,
        );
      }

      if (submitterProvenanceChanged(entry)) {
        addProvenanceFinding(
          report,
          "error",
          `direct_pr_existing_provenance_change_${entry.filename}`,
          "Direct contributor PRs cannot change submitter provenance on existing content",
          `${entry.filename}: leave existing submittedBy/submittedByUrl unchanged; maintainers can handle attribution corrections separately.`,
        );
        continue;
      }

      if (
        existingEntryHasOnlyMetadataUpdates(entry) ||
        isSourceCorrection(entry)
      ) {
        continue;
      }
    }

    const provenance = entry.provenance;
    if (!provenance.submittedBy || !provenance.submittedByUrl) {
      addProvenanceFinding(
        report,
        "error",
        `missing_direct_pr_submitter_${entry.filename}`,
        "Direct contributor PR content must include submittedBy and submittedByUrl",
        `${entry.filename}: add submittedBy: ${prAuthor || "<your GitHub handle>"} and submittedByUrl: https://github.com/${prAuthor || "<your GitHub handle>"}`,
      );
      continue;
    }

    if (prAuthor && !sameGitHubLogin(provenance.submittedBy, prAuthor)) {
      addProvenanceFinding(
        report,
        "error",
        `direct_pr_submitter_mismatch_${entry.filename}`,
        "Direct contributor PR submittedBy must match the PR author",
        `${entry.filename}: submittedBy=${provenance.submittedBy}, prAuthor=${prAuthor}`,
      );
    }

    if (
      provenance.submittedByUrl &&
      !sameGitHubLogin(provenance.submittedByUrl, provenance.submittedBy)
    ) {
      addProvenanceFinding(
        report,
        "error",
        `direct_pr_submitter_url_mismatch_${entry.filename}`,
        "Direct contributor PR submittedByUrl must match submittedBy",
        `${entry.filename}: ${provenance.submittedByUrl}`,
      );
    }
  }
}

function tierFromFlags(flags) {
  if (flags.some((flag) => flag.severity === "critical")) return "critical";
  const score = flags.reduce(
    (total, flag) => total + (SEVERITY_WEIGHT[flag.severity] ?? 0),
    0,
  );
  if (score >= 7) return "high";
  if (score >= 3) return "medium";
  return "low";
}

function directContentRequestChangesReasons(report = {}) {
  if (report.subject?.type !== "pull_request") return [];
  const reasons = [];
  const sourceType = report.sourceType || report.subject?.sourceType;
  const isExternalDirect = sourceType === "external_direct";
  const isDirectContentShape =
    Number(report.changedFileCount || 0) === 1 &&
    Number(report.contentFileCount || 0) === 1;
  if (!isExternalDirect && !isDirectContentShape) return [];

  const flags = new Set((report.reviewFlags || []).map((flag) => flag.id));
  const warnings = new Set(
    (report.classificationWarnings || []).map((warning) => warning.id),
  );
  const externalOnlyFlags = new Set(["community_local_download_request"]);
  const externalOnlyWarnings = new Set([
    "generated_readme_change",
    "generated_registry_artifact_change",
    "community_package_artifact_change",
    "unsafe_package_verified_true",
  ]);

  for (const finding of report.provenanceFindings || []) {
    if (finding.blocking) {
      reasons.push(
        `Provenance validation failed: ${finding.summary} (${finding.id}).`,
      );
    }
  }

  const flagReasons = {
    invalid_frontmatter: "Content frontmatter could not be parsed.",
    missing_pr_file_content:
      "Content file could not be read through the GitHub API.",
    community_local_download_request:
      "Community PRs cannot request HeyClaude-hosted /downloads package URLs.",
    commercial_listing_route:
      "Submit standalone gateways through the tools/app listing flow.",
    affiliate_referral_url:
      "Contributor content cannot include affiliate or referral URL parameters.",
    non_https_executable_source:
      "Install or usage instructions fetch executable content from a non-HTTPS URL.",
    unsafe_install_pipeline:
      "Install instructions include a destructive or remote-code execution pipeline.",
    mutable_script_install_source:
      "Install instructions run a cloned local installer script without immutable script source evidence.",
    embedded_secret:
      "Submission appears to include a real secret or API token.",
    malicious_data_theft_capability:
      "Submission appears to advertise credential, token, session, or wallet theft.",
    prohibited_content:
      "Submission appears to include clearly unacceptable content.",
  };
  for (const [id, reason] of Object.entries(flagReasons)) {
    if (!isExternalDirect && externalOnlyFlags.has(id)) continue;
    if (flags.has(id)) reasons.push(`${reason} (${id}).`);
  }

  for (const flag of report.reviewFlags || []) {
    if (flag.severity === "critical" && !flagReasons[flag.id]) {
      reasons.push(
        `Critical content policy finding must be resolved (${flag.id}).`,
      );
    }
  }

  const warningReasons = {
    category_path_mismatch:
      "Content category frontmatter must match the content path.",
    generated_readme_change:
      "Direct contributor PRs should not edit README.md; maintainer automation regenerates it.",
    generated_registry_artifact_change:
      "Direct contributor PRs should not edit generated registry/data/download artifacts.",
    community_package_artifact_change:
      "Community PRs cannot add HeyClaude-hosted packages.",
    unsafe_package_verified_true:
      "External contributor PRs cannot mark packages as packageVerified: true.",
    missing_safety_notes:
      "Sensitive execution, install, package, background, or write behavior needs safetyNotes disclosure.",
    missing_privacy_notes:
      "Credential, local data, telemetry, or third-party data behavior needs privacyNotes disclosure.",
    tools_category_routing:
      "Use the tools form for standalone apps or placement requests. Describe the workflow for integrations.",
    tools_listing_metadata_missing:
      "Tools listings need website, docs/demo, pricing, disclosure, application category, and operating system fields.",
  };
  for (const [id, reason] of Object.entries(warningReasons)) {
    if (!isExternalDirect && externalOnlyWarnings.has(id)) continue;
    if (warnings.has(id)) reasons.push(`${reason} (${id}).`);
  }

  return [...new Set(reasons)];
}

function buildReport({ args, files, headRepo, baseRepo, headRef, sourceType }) {
  const prAuthor = normalizeText(args["pr-author"] || process.env.PR_AUTHOR);
  const report = {
    subject: {
      type: "pull_request",
      number: Number(args["pr-number"] || process.env.PR_NUMBER) || null,
      sourceType,
    },
    sourceType,
    reviewFlags: [],
    classificationWarnings: [],
    provenanceFindings: [],
    trustSignals: [],
    sourceUrls: [],
    contentProvenance: [],
    pullRequest: {
      title: normalizeText(args["pr-title"] || process.env.PR_TITLE),
      url: normalizeText(args["pr-url"] || process.env.PR_URL),
      user: prAuthor ? { login: prAuthor } : {},
      head: { ref: headRef, repo: { full_name: headRepo } },
      base: { repo: { full_name: baseRepo } },
    },
    // A file moved into an entry's path is one changed file, not two.
    changedFileCount: files.filter((file) => file.status !== "removed").length,
  };
  const contentFiles = files.filter(
    (file) =>
      /^content\/[^/]+\/[^/]+\.mdx$/i.test(normalizeText(file.filename)) &&
      normalizeText(file.status) !== "removed",
  );
  report.contentFileCount = contentFiles.length;

  addGeneratedArtifactSignals(report, files, sourceType);

  const entries = [];
  for (const file of contentFiles) {
    const content = normalizeText(file.content);
    if (!content) {
      addFlag(
        report,
        "medium",
        "missing_pr_file_content",
        "PR content file could not be read",
        file.filename,
      );
      continue;
    }

    let parsed;
    try {
      parsed = parseMdxFrontmatter(content);
    } catch (error) {
      addFlag(
        report,
        "medium",
        "invalid_frontmatter",
        "PR content frontmatter could not be parsed",
        `${file.filename}: ${error.message}`,
      );
      parsed = { data: {}, content };
    }

    const category = prFileCategory(file.filename);
    const fields = frontmatterFields(parsed.data, category);
    const provenance = frontmatterProvenance(parsed.data);
    const baseParsed =
      typeof file.baseContent === "string"
        ? parseMdxFrontmatter(file.baseContent)
        : { data: {} };
    const baseProvenance = frontmatterProvenance(baseParsed.data);
    if (fields.category && fields.category !== category) {
      addClassificationWarning(
        report,
        "category_path_mismatch",
        "Content category frontmatter must match the content file path",
        `${file.filename}: ${fields.category} != ${category}`,
      );
    }
    if (
      sourceType === "external_direct" &&
      parsed.data?.packageVerified === true
    ) {
      addClassificationWarning(
        report,
        "unsafe_package_verified_true",
        "External contributor PRs cannot mark packageVerified: true",
        file.filename,
      );
    }

    entries.push({
      filename: file.filename,
      status: normalizeText(file.status) || "modified",
      baseExists: typeof file.baseContent === "string",
      fields,
      provenance,
      baseProvenance,
      frontmatterData: parsed.data || {},
      baseFrontmatterData: baseParsed.data || {},
      contentBody: parsed.content || "",
      baseContentBody: baseParsed.content || "",
    });
    addContentRiskSignals(report, fields, content);
    addDisclosureNoteSignals(report, fields);
    addToolListingClassificationSignals(report, fields, content);
  }

  validatePrProvenance(report, entries, prAuthor, sourceType);
  report.riskTier = tierFromFlags(report.reviewFlags);
  return report;
}

function writeOutput(outputPath, report, failures) {
  if (!outputPath) return;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(
    outputPath,
    `${JSON.stringify(
      {
        ok: failures.length === 0,
        failures,
        riskTier: report.riskTier,
        sourceType: report.sourceType || report.subject?.sourceType,
        requestChangesReasons: report.requestChangesReasons || [],
        reviewFlags: report.reviewFlags || [],
        classificationWarnings: report.classificationWarnings || [],
        provenanceFindings: report.provenanceFindings || [],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

// Contributor-controlled text, shown as inline code in the job summary.
function summaryCode(value) {
  return normalizeText(value)
    .replace(/[`\r\n]+/g, " ")
    .slice(0, 300);
}

function writeSummary(summaryPath, report, failures) {
  if (!summaryPath) return;
  const lines = [
    "## HeyClaude content policy",
    "",
    failures.length
      ? `Status: failed (${failures.length} blocker${failures.length === 1 ? "" : "s"})`
      : "Status: passed",
    `Risk tier: ${report.riskTier || "unknown"}`,
    "",
  ];
  if (failures.length) {
    lines.push("### Blockers", "");
    for (const failure of failures) lines.push(`- ${failure}`);
    lines.push("");
  }
  const notes = (report.reviewFlags || []).filter(
    (flag) => flag.severity === "low" || flag.severity === "info",
  );
  if (notes.length) {
    lines.push("### For the reviewer", "");
    for (const flag of notes) {
      lines.push(
        `- ${flag.summary}${flag.detail ? `: \`${summaryCode(flag.detail)}\`` : ""}`,
      );
    }
    lines.push("");
  }
  fs.appendFileSync(summaryPath, lines.join("\n"));
}

function main() {
  const args = parseArgs();
  const repoRoot = path.resolve(args["repo-root"] || process.cwd());
  const headRepo = normalizeText(args["head-repo"] || process.env.HEAD_REPO);
  const baseRepo = normalizeText(
    args["base-repo"] || process.env.BASE_REPO || process.env.GITHUB_REPOSITORY,
  );
  const headRef = normalizeText(args["head-ref"] || process.env.HEAD_REF);
  const sourceType = sourceTypeFromContext({
    args,
    headRepo,
    baseRepo,
    headRef,
  });
  const files = resolveFiles({ repoRoot, args });

  const report = buildReport({
    args,
    files,
    headRepo,
    baseRepo,
    headRef,
    sourceType,
  });
  const failures = directContentRequestChangesReasons(report);
  report.requestChangesReasons = failures;

  writeOutput(
    args.output || process.env.CONTENT_POLICY_OUTPUT,
    report,
    failures,
  );
  writeSummary(process.env.GITHUB_STEP_SUMMARY, report, failures);

  if (!failures.length) {
    console.log("HeyClaude content policy passed.");
    return;
  }

  for (const failure of failures) {
    console.error(`::error::${annotationText(failure)}`);
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

main();
