/**
 * Pure submission-spec builders.
 *
 * This module holds the deterministic field-model and intake-spec layer used
 * to describe HeyClaude submission forms. Nothing here touches the network —
 * given the same category and options the output is byte-stable.
 *
 * The public package surface (`submission-spec.js` /
 * `@heyclaude/registry/submission-spec`) re-exports everything below so
 * existing imports stay unchanged.
 */
import categorySpec from "./category-spec.json" with { type: "json" };
import { HOOK_EVENTS } from "./content-schema-lib.js";

export const SUBMISSION_SPEC_SCHEMA_VERSION = 3;

export const RISK_BEARING_SUBMISSION_CATEGORIES = new Set([
  "mcp",
  "hooks",
  "skills",
  "plugins",
  "commands",
  "statuslines",
]);

export const BASE_FIELDS = [
  {
    id: "name",
    label: "Name",
    type: "text",
    required: true,
    placeholder: "Human-readable listing name",
  },
  {
    id: "slug",
    label: "Slug",
    type: "text",
    required: true,
    placeholder: "kebab-case-slug",
    helpText: "Kebab-case only. Maintainers may adjust before merge.",
  },
  {
    id: "category",
    label: "Category",
    type: "category",
    required: true,
  },
  {
    id: "github_url",
    label: "GitHub URL",
    type: "url",
    required: false,
    placeholder: "https://github.com/owner/repo",
  },
  {
    id: "docs_url",
    label: "Docs URL",
    type: "url",
    required: false,
    placeholder: "https://...",
  },
  {
    id: "brand_name",
    label: "Brand name",
    type: "text",
    required: false,
    placeholder: "Asana, Anthropic, Linear",
    helpText:
      "Optional provider name for logo matching and contributor review.",
  },
  {
    id: "brand_domain",
    label: "Brand domain",
    type: "text",
    required: false,
    placeholder: "asana.com",
    helpText:
      "Optional canonical provider domain. Do not use GitHub or docs hosting domains unless that is the brand.",
  },
  {
    id: "author",
    label: "Author",
    type: "text",
    required: false,
    placeholder: "GitHub handle, company, or maintainer name",
  },
  {
    id: "contact_email",
    label: "Public contact",
    type: "text",
    required: false,
    placeholder: "@github-handle or email if you want it public",
    helpText:
      "Optional. This may be copied into a public GitHub PR, so do not include private contact details.",
  },
  {
    id: "tags",
    label: "Tags",
    type: "text",
    required: false,
    placeholder: "claude, mcp, automation",
    helpText: "Comma-separated.",
  },
  {
    id: "description",
    label: "Description",
    type: "textarea",
    required: true,
    placeholder: "Explain what this does, why it matters, and when to use it.",
  },
  {
    id: "card_description",
    label: "Card description",
    type: "textarea",
    required: true,
    placeholder: "Short browse-card preview text.",
  },
];

export const FIELD_LIBRARY = {
  full_copyable_content: {
    id: "full_copyable_content",
    label: "Full copyable content",
    type: "textarea",
    required: true,
    render: "markdown",
    placeholder: "Paste the complete usable prompt, config, script, or rule.",
  },
  install_command: {
    id: "install_command",
    label: "Install command",
    type: "text",
    required: true,
    placeholder: "npx -y @org/package",
  },
  usage_snippet: {
    id: "usage_snippet",
    label: "Usage snippet",
    type: "textarea",
    required: true,
    render: "markdown",
    placeholder: "Show how someone actually uses this.",
  },
  command_syntax: {
    id: "command_syntax",
    label: "Command syntax",
    type: "text",
    required: true,
    placeholder: "/command [path] [options]",
  },
  trigger: {
    id: "trigger",
    label: "Trigger",
    type: "select",
    required: true,
    options: [...HOOK_EVENTS],
  },
  guide_content: {
    id: "guide_content",
    label: "Guide content",
    type: "textarea",
    required: true,
    render: "markdown",
    placeholder: "Paste the full guide content.",
  },
  items: {
    id: "items",
    label: "Items",
    type: "textarea",
    required: true,
    placeholder: "category/slug list, one per line.",
  },
  script_language: {
    id: "script_language",
    label: "Script language",
    type: "select",
    required: true,
    options: ["bash", "zsh", "fish", "python", "javascript", "other"],
  },
  skill_type: {
    id: "skill_type",
    label: "Skill type",
    type: "select",
    required: true,
    options: categorySpec.skillTypeValues,
  },
  skill_level: {
    id: "skill_level",
    label: "Skill level",
    type: "select",
    required: true,
    options: categorySpec.skillLevelValues,
  },
  verification_status: {
    id: "verification_status",
    label: "Verification status",
    type: "select",
    required: true,
    options: categorySpec.verificationStatusValues,
  },
};

export const OPTIONAL_FIELDS = [
  {
    id: "verified_at",
    label: "Verified date (YYYY-MM-DD)",
    type: "text",
    required: false,
    placeholder: "Required for capability packs.",
  },
  {
    id: "download_url",
    label: "Download URL",
    type: "url",
    required: false,
    placeholder: "https://...",
    helpText:
      "Only use this for a real package, archive, or release download URL. Use GitHub URL or retrieval sources for source tree/blob paths. Community submissions cannot request local /downloads hosting.",
  },
  {
    id: "config_snippet",
    label: "Config snippet",
    type: "textarea",
    required: false,
    render: "markdown",
  },
  {
    id: "retrieval_sources",
    label: "Retrieval sources",
    type: "textarea",
    required: false,
    placeholder: "Official docs or source URLs used for verification.",
  },
  {
    id: "tested_platforms",
    label: "Tested platforms",
    type: "text",
    required: false,
    placeholder: "Only the apps you ran it in, such as Claude Code.",
  },
  {
    id: "safety_notes",
    label: "Safety notes",
    type: "textarea",
    required: false,
    placeholder:
      "One note per line. Execution, permissions, destructive actions, background workers, network access, or install risk.",
    helpText:
      'Required for risk-bearing assets. Use "Not applicable: ..." only when there is genuinely no runtime/install/file/network/credential behavior. Up to 8 notes, 320 characters per note.',
  },
  {
    id: "privacy_notes",
    label: "Privacy notes",
    type: "textarea",
    required: false,
    placeholder:
      "One note per line. Local files, logs, credentials, telemetry, third-party data handling, or user data exposure.",
    helpText:
      'Required for risk-bearing assets. Use "Not applicable: ..." only when there is genuinely no local data, logging, credential, telemetry, or third-party data behavior. Up to 8 notes, 320 characters per note.',
  },
];

export function fieldFor(id, required = false) {
  const field = FIELD_LIBRARY[id] ??
    OPTIONAL_FIELDS.find((candidate) => candidate.id === id) ?? {
      id,
      label: id.replaceAll("_", " "),
      type: "text",
    };

  return {
    ...field,
    required,
  };
}

const INSTALL_COMMANDS = {
  // examples/content/SCHEMA.md, "How a skill installs".
  skills: {
    placeholder: "npx skills add owner/repo --skill name",
    helpText:
      "The command that installs the skill from its own source. If the full copyable content below is the skill itself, use npx skills add https://heyclau.de/entry/skills/<slug>, and its page here installs it. For a skill that cannot be installed, open a pull request with installable: false instead.",
  },
  plugins: {
    placeholder: "claude plugin install name --marketplace owner/repo",
    helpText:
      "The command that installs the plugin from its marketplace. For a plugin in Anthropic's marketplace, use claude plugin install name@claude-plugins-official.",
  },
};

export function buildSubmissionFieldModel(category) {
  const spec = categorySpec.categories[category];
  if (!spec) return null;
  const required = new Set([
    ...categorySpec.commonIssueRequiredFields,
    ...(spec.submissionRequired ?? []),
  ]);
  if (RISK_BEARING_SUBMISSION_CATEGORIES.has(category)) {
    required.add("safety_notes");
    required.add("privacy_notes");
  }
  const fieldIds = [
    ...BASE_FIELDS.map((field) => field.id),
    ...(spec.submissionRequired ?? []),
  ];

  if (category === "skills") {
    fieldIds.push(
      "download_url",
      "full_copyable_content",
      "verified_at",
      "retrieval_sources",
      "tested_platforms",
    );
  }
  if (
    category === "mcp" ||
    category === "hooks" ||
    category === "statuslines"
  ) {
    fieldIds.push("config_snippet");
  }
  if (RISK_BEARING_SUBMISSION_CATEGORIES.has(category)) {
    fieldIds.push("safety_notes", "privacy_notes");
  }

  const fields = fieldIds
    .filter((id, index, list) => list.indexOf(id) === index)
    .map((id) => {
      const baseField = BASE_FIELDS.find((field) => field.id === id);
      return {
        ...(baseField ?? fieldFor(id)),
        ...(id === "install_command" ? INSTALL_COMMANDS[category] : {}),
        required: required.has(id),
      };
    });

  return {
    schemaVersion: SUBMISSION_SPEC_SCHEMA_VERSION,
    category,
    label: spec.label,
    description: spec.description,
    template: spec.template,
    fields,
  };
}

export function submitUrlForOrigin(origin) {
  if (!origin) return "";
  try {
    const url = new URL("/submit", origin);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function buildSubmissionSpecs(options = {}) {
  const categories = Object.fromEntries(
    categorySpec.submissionOrder.map((category) => [
      category,
      buildSubmissionFieldModel(category),
    ]),
  );

  const submitUrl = submitUrlForOrigin(options.siteUrl || options.origin);
  return {
    schemaVersion: SUBMISSION_SPEC_SCHEMA_VERSION,
    categories,
    prIntake: {
      mode: "github_app_user_fork_pr",
      ...(submitUrl ? { submitUrl } : {}),
      contentGateBaseRef: "main",
    },
  };
}
