import { configProblem } from "@heyclaude/mcp/draft-config";
import { HOOK_TRIGGERS, type Category } from "@/types/registry";

export type FieldKind = "date" | "text" | "textarea" | "url" | "code" | "tags" | "select";

export interface SpecField {
  key: string;
  label: string;
  help?: string;
  kind: FieldKind;
  required?: boolean;
  options?: string[];
  maxLen?: number;
  placeholder?: string;
}

export interface CategorySpec {
  category: Category;
  blurb: string;
  fields: SpecField[];
  riskBearing: boolean;
  webOnly?: boolean;
  exampleSafety?: string[];
  examplePrivacy?: string[];
}

const COMMON: SpecField[] = [
  { key: "name", label: "Name", kind: "text", required: true, maxLen: 120 },
  {
    key: "slug",
    label: "Slug",
    kind: "text",
    required: true,
    maxLen: 120,
    placeholder: "kebab-case-name",
    help: "Use lowercase words separated by hyphens. The slug follows the name until you edit it.",
  },
  {
    key: "description",
    label: "Description",
    kind: "textarea",
    required: true,
    maxLen: 1000,
    placeholder: "What it does, when to use it, and what makes it useful.",
    help: "Describe one practical workflow. Include any account, subscription or usage credit requirements.",
  },
  {
    key: "card_description",
    label: "Card description",
    kind: "text",
    required: true,
    maxLen: 180,
    placeholder: "Short browse-card preview text.",
  },
  { key: "author", label: "Author or organization", kind: "text", maxLen: 120 },
  {
    key: "github_url",
    label: "GitHub URL",
    kind: "url",
    placeholder: "https://github.com/owner/repo",
  },
  {
    key: "docs_url",
    label: "Docs URL",
    kind: "url",
    placeholder: "https://example.com/docs",
  },
  {
    key: "contact_email",
    label: "Public contact",
    kind: "text",
    maxLen: 120,
    placeholder: "@github-handle or public email",
    help: "This may be copied into a public GitHub PR. Do not enter private contact details.",
  },
  { key: "tags", label: "Tags", kind: "tags", help: "Comma-separated, up to 8." },
];

const SAFETY_EXAMPLES = [
  "Runs local commands; review before installing.",
  "May write files or call third-party APIs depending on configuration.",
];

const PRIVACY_EXAMPLES = [
  "May send prompts, files, logs, or credentials to a third-party service.",
  "Stores local config under the user's home directory.",
];

export const REVIEW_FIELDS: SpecField[] = [
  {
    key: "verification_steps",
    label: "Working example",
    kind: "textarea",
    maxLen: 2000,
    placeholder:
      "I asked Claude to list open tasks in a test project. It returned the three tasks I had created.",
    help: "Name the client and version you tested. Share a redacted input and result or link a working demo. Explain what this adds over similar listings.",
  },
  {
    key: "affiliation",
    label: "Your relationship to the project",
    kind: "text",
    maxLen: 200,
    placeholder: "I maintain this project.",
    help: "Identify the operator, a public support channel and any role or financial interest you have.",
  },
];

const COPY_FIELD: SpecField = {
  key: "full_copyable_content",
  label: "Full copyable content",
  kind: "code",
  required: true,
  maxLen: 30_000,
  help: "Paste the complete usable prompt, config, script, rule, or asset.",
};

export const SUBMISSION_SPEC: Record<Category, CategorySpec> = {
  agents: {
    category: "agents",
    blurb: "Reusable Claude agents with a defined role, system prompt, and tool surface.",
    riskBearing: false,
    fields: [...COMMON, COPY_FIELD],
  },
  rules: {
    category: "rules",
    blurb: "CLAUDE.md, AGENTS.md, or editor rule sets the model should follow.",
    riskBearing: false,
    fields: [...COMMON, COPY_FIELD],
  },
  mcp: {
    category: "mcp",
    blurb: "MCP servers exposing tools, resources, or prompts.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "install_command",
        label: "Install command",
        kind: "code",
        required: true,
        placeholder: "npx -y @org/mcp-server",
      },
      {
        key: "usage_snippet",
        label: "Usage snippet",
        kind: "textarea",
        required: true,
        placeholder: "Show how someone actually uses or configures this server.",
      },
      {
        key: "config_snippet",
        label: "Client config snippet",
        required: true,
        placeholder: '{"mcpServers":{"example":{"type":"http","url":"https://example.com/mcp"}}}',
        help: "Include one server. Use placeholders for credentials and remove private URLs.",
        kind: "code",
        maxLen: 4000,
      },
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  skills: {
    category: "skills",
    blurb: "Skill packages with a SKILL.md plus optional scripts and resources.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "usage_snippet",
        label: "Usage snippet",
        kind: "textarea",
        required: true,
      },
      {
        key: "skill_type",
        label: "Skill type",
        kind: "select",
        required: true,
        options: ["general", "capability-pack"],
        help: "For a capability pack, select expert and include the verification date and retrieval sources.",
      },
      {
        key: "skill_level",
        label: "Skill level",
        kind: "select",
        required: true,
        options: ["foundational", "advanced", "expert"],
      },
      {
        key: "verification_status",
        label: "Verification status",
        kind: "select",
        required: true,
        options: ["draft", "validated", "production"],
      },
      {
        key: "verified_at",
        label: "Verified date",
        kind: "date",
        help: "When did you last check the skill? Required for capability packs.",
      },
      {
        key: "install_command",
        label: "Install command",
        kind: "code",
        required: true,
        placeholder: "npx skills add owner/repo --skill name",
        help: "The command that installs the skill from its own source. If the full copyable content below is the skill itself, use npx skills add https://heyclau.de/entry/skills/<slug>, and its page here installs it. For a skill that cannot be installed, open a pull request with installable: false instead.",
      },
      {
        key: "download_url",
        label: "Download/package URL",
        kind: "url",
        help: "Only use for a real package, archive, or release download. GitHub tree/blob paths belong in source or retrieval sources.",
      },
      COPY_FIELD,
      {
        key: "retrieval_sources",
        label: "Retrieval sources",
        kind: "textarea",
        placeholder: "Official docs or source URLs used for verification.",
      },
      {
        key: "tested_platforms",
        label: "Tested platforms",
        kind: "tags",
        placeholder: "Only the apps you ran it in, such as Claude Code",
      },
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  plugins: {
    category: "plugins",
    blurb: "Claude Code plugins from a public marketplace.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "install_command",
        label: "Install command",
        kind: "code",
        required: true,
        placeholder: "claude plugin install name --marketplace owner/repo",
      },
      {
        key: "usage_snippet",
        label: "Usage snippet",
        kind: "textarea",
        required: true,
        placeholder: "The first thing to ask or run after the install.",
      },
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  hooks: {
    category: "hooks",
    blurb: "Claude Code lifecycle hooks.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "trigger",
        label: "Trigger",
        kind: "select",
        required: true,
        options: [...HOOK_TRIGGERS],
      },
      {
        key: "usage_snippet",
        label: "Usage snippet",
        kind: "textarea",
        required: true,
      },
      COPY_FIELD,
      { key: "config_snippet", label: "Config snippet", kind: "code", maxLen: 4000 },
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  commands: {
    category: "commands",
    blurb: "Slash commands for Claude Code or adjacent agent harnesses.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "command_syntax",
        label: "Command syntax",
        kind: "code",
        required: true,
        placeholder: "/refactor <path> [--dry-run]",
      },
      {
        key: "usage_snippet",
        label: "Usage snippet",
        kind: "textarea",
        required: true,
      },
      COPY_FIELD,
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  statuslines: {
    category: "statuslines",
    blurb: "Custom statusline scripts.",
    riskBearing: true,
    fields: [
      ...COMMON,
      {
        key: "script_language",
        label: "Script language",
        kind: "select",
        required: true,
        options: ["bash", "zsh", "fish", "python", "javascript", "other"],
      },
      COPY_FIELD,
      { key: "config_snippet", label: "Config snippet", kind: "code", maxLen: 4000 },
    ],
    exampleSafety: SAFETY_EXAMPLES,
    examplePrivacy: PRIVACY_EXAMPLES,
  },
  guides: {
    category: "guides",
    blurb: "Long-form guides and tutorials.",
    riskBearing: false,
    fields: [
      ...COMMON,
      {
        key: "guide_content",
        label: "Guide content",
        kind: "code",
        required: true,
        maxLen: 30_000,
      },
    ],
  },
  collections: {
    category: "collections",
    blurb: "Curated collections of registry entries.",
    riskBearing: false,
    fields: [
      ...COMMON,
      {
        key: "items",
        label: "Items",
        kind: "textarea",
        required: true,
        placeholder: "agents/code-reviewer\nmcp/postgres-mcp",
      },
    ],
  },
  tools: {
    category: "tools",
    blurb: "Standalone apps use the tool listing form. Integrations use their own category.",
    riskBearing: false,
    webOnly: true,
    fields: [...COMMON],
  },
};

export interface PreflightIssue {
  kind: "blocker" | "warning" | "info";
  message: string;
}

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type SubmissionDrafts = Partial<Record<Category, Record<string, string>>>;

// Keep each category's answers in this tab only. Store a slug only when the
// contributor explicitly overrides the suggestion.
export function submissionFields(
  category: Category | "",
  drafts: SubmissionDrafts,
): Record<string, string> {
  const draft = category ? drafts[category] : undefined;
  return { ...draft, slug: draft?.slug ?? slugify(draft?.name ?? "") };
}

/**
 * The draft that a link to the form brings along, as the connector and the
 * skill validator write it: `/submit#category=mcp&name=...`. Older versions of
 * the connector put it into the query.
 */
export function linkedDraft(location: { hash: string; search: string }) {
  const params = [location.hash.slice(1), location.search]
    .map((text) => new URLSearchParams(text))
    .find((found) => found.has("category"));
  const category = params?.get("category") ?? "";
  const spec = Object.hasOwn(SUBMISSION_SPEC, category)
    ? SUBMISSION_SPEC[category as Category]
    : undefined;
  if (!params || !spec || spec.webOnly) return null;

  const fields: Record<string, string> = {};
  for (const { key, kind } of [
    ...spec.fields,
    ...REVIEW_FIELDS,
    { key: "safety_notes", kind: "textarea" },
    { key: "privacy_notes", kind: "textarea" },
  ]) {
    const value = params.get(key)?.trim();
    if (!value) continue;
    // A field of one line shows only that, so it must not hold more.
    fields[key] = ["textarea", "code"].includes(kind) ? value : value.replace(/\s+/g, " ");
  }
  // The suggested slug follows the name while somebody edits it.
  if (fields.slug === slugify(fields.name ?? "")) delete fields.slug;
  return { category: spec.category, fields };
}

export function noteLimits(input: string) {
  const notes =
    input.trim() === "_No response_"
      ? []
      : input
          .split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean);
  return {
    lengths: notes.map((note) => note.length),
    tooMany: notes.length > 8,
    tooLong: notes.some((note) => note.length > 320),
  };
}

function httpsUrl(value: string) {
  if (!value.trim()) return true;
  return value.trim().toLowerCase().startsWith("https://");
}

export function preflight(category: Category | "", data: Record<string, string>): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (!category) {
    issues.push({ kind: "blocker", message: "Pick a category." });
    return issues;
  }
  const spec = SUBMISSION_SPEC[category];
  if (spec.webOnly) {
    issues.push({
      kind: "warning",
      message: "This category needs maintainer routing before website import is enabled.",
    });
  }
  for (const f of spec.fields) {
    if (f.maxLen && data[f.key]?.length > f.maxLen)
      issues.push({ kind: "blocker", message: f.label + " exceeds " + f.maxLen + " characters." });
    if (f.required && !data[f.key]?.trim()) {
      issues.push({ kind: "blocker", message: `Missing required field: ${f.label}` });
    }
  }
  if (data.slug && slugify(data.slug) !== data.slug.trim()) {
    issues.push({ kind: "blocker", message: "Slug must be lowercase kebab-case." });
  }
  for (const field of ["github_url", "docs_url", "download_url"]) {
    if (!httpsUrl(data[field] || "")) {
      issues.push({ kind: "blocker", message: `${field.replaceAll("_", " ")} must be HTTPS.` });
    }
  }
  if (!data.github_url?.trim() && !data.docs_url?.trim()) {
    issues.push({ kind: "blocker", message: "Add at least one source or docs URL." });
  }
  for (const [label, raw] of [
    ["Safety", data.safety_notes],
    ["Privacy", data.privacy_notes],
  ] as const) {
    const { tooMany, tooLong } = noteLimits(raw ?? "");
    if (tooMany || tooLong)
      issues.push({
        kind: "blocker",
        message: label + " notes allow up to 8 lines of 320 characters each.",
      });
  }
  if (category === "skills" && data.skill_type === "capability-pack") {
    if (!data.verified_at?.trim())
      issues.push({ kind: "blocker", message: "Add the date you verified this capability pack." });
    if (data.skill_level !== "expert")
      issues.push({ kind: "blocker", message: "Choose expert for a capability pack." });
    if (!data.retrieval_sources?.trim())
      issues.push({
        kind: "blocker",
        message: "Add the retrieval sources used to verify this capability pack.",
      });
  }
  if (category === "mcp" && data.config_snippet?.trim()) {
    const problem = configProblem(data.config_snippet);
    if (problem) issues.push({ kind: "blocker", message: problem });
  }
  if (category === "mcp" && data.install_command && data.config_snippet) {
    const packages = (s: string): string[] => s.match(/@[a-z0-9._-]+\/[a-z0-9._-]+/gi) ?? [];
    const configPackages = packages(data.config_snippet);
    const commandPackages = packages(data.install_command);
    if (
      configPackages.length &&
      commandPackages.length &&
      !commandPackages.some((name) => configPackages.includes(name))
    ) {
      issues.push({
        kind: "warning",
        message:
          "The install and config examples name different packages. Check that they start the same server.",
      });
    }
  }
  if (spec.riskBearing) {
    if (!noteLimits(data.safety_notes ?? "").lengths.length) {
      issues.push({ kind: "blocker", message: "Safety notes are required for this category." });
    }
    if (!noteLimits(data.privacy_notes ?? "").lengths.length) {
      issues.push({ kind: "blocker", message: "Privacy notes are required for this category." });
    }
  }
  return issues;
}

// These friendly form labels differ from the headings recognized by the PR parser.
const PACKET_HEADINGS: Record<string, string> = {
  verified_at: "Verified date (YYYY-MM-DD)",
  author: "Author",
  config_snippet: "Config snippet",
  download_url: "Download URL",
  verification_steps: "Verification steps",
  affiliation: "Affiliation",
};

export function buildSubmissionPacket(
  category: Category | "",
  data: Record<string, string>,
): string {
  // Manual reviews and interrupted preflights have no server preview.
  const fields = category
    ? [
        ...SUBMISSION_SPEC[category].fields,
        { key: "safety_notes", label: "Safety notes" },
        { key: "privacy_notes", label: "Privacy notes" },
        ...REVIEW_FIELDS,
      ]
    : COMMON;
  const sections = category ? [`### Category\n\n${category}`] : [];
  for (const { key, label } of fields) {
    if (data[key]?.trim()) sections.push(`### ${PACKET_HEADINGS[key] ?? label}\n\n${data[key]}`);
  }
  return sections.join("\n\n");
}
