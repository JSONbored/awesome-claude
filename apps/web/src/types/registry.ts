export type Category =
  | "agents"
  | "mcp"
  | "tools"
  | "skills"
  | "plugins"
  | "rules"
  | "commands"
  | "hooks"
  | "guides"
  | "collections"
  | "statuslines";

export type Harness = Platform;

export type TrustLevel = "trusted" | "review" | "limited" | "blocked";
export type SourceStatus = "source-backed" | "first-party" | "external" | "unverified";
export type InstallType = "cli" | "config" | "copy" | "package" | "manual";
export type Platform =
  | "claude-code"
  | "claude-desktop"
  | "cursor"
  | "vscode"
  | "windsurf"
  | "codex"
  | "gemini"
  | "raycast"
  | "cli"
  | "aider"
  | "zed"
  | "continue";

/** Hook lifecycle events, in the order of the registry's HOOK_EVENTS. */
export const HOOK_TRIGGERS = [
  "SessionStart",
  "Setup",
  "UserPromptSubmit",
  "UserPromptExpansion",
  "PreSkillShellCommand",
  "PreToolUse",
  "PermissionRequest",
  "PermissionDenied",
  "PostToolUse",
  "PostToolUseFailure",
  "PostToolBatch",
  "Notification",
  "MessageDisplay",
  "SubagentStart",
  "SubagentStop",
  "TaskCreated",
  "TaskCompleted",
  "Stop",
  "StopFailure",
  "Interrupt",
  "TeammateIdle",
  "InstructionsLoaded",
  "ConfigChange",
  "CwdChanged",
  "DirectoryAdded",
  "FileChanged",
  "WorktreeCreate",
  "WorktreeRemove",
  "PreCompact",
  "PostCompact",
  "PreModelSwitch",
  "PostModelSwitch",
  "PreModelRequest",
  "PostModelRequest",
  "Elicitation",
  "ElicitationResult",
  "SessionEnd",
] as const;
export type HookTrigger = (typeof HOOK_TRIGGERS)[number];

export type ClaimStatus = "unclaimed" | "pending" | "verified";
export type SkillLevel = "foundational" | "advanced" | "expert";
export type SkillType = "general" | "capability-pack";
export type VerificationStatus = "draft" | "validated" | "production";
export type PlatformSupport = "native-skill" | "adapter" | "manual-context" | "unsupported";

export interface EntryTrustSignals {
  firstPartyEditorial?: boolean;
  packageVerified?: boolean;
  packageTrust?: string | null;
  packageChecksum?: string;
  checksumPresent?: boolean;
  sourceUrlCount?: number;
  sourceUrls?: string[];
  sourceStatus?: string;
  lastVerifiedAt?: string;
  adapterGenerated?: boolean;
  platforms?: string[];
  supportLevels?: string[];
  hasProvenance?: boolean;
  hasSafetyNotes?: boolean;
  hasPrivacyNotes?: boolean;
}

export interface Provenance {
  submittedBy?: string;
  submittedByUrl?: string;
  submittedAt?: string;
  sourceSubmissionUrl?: string;
  importPrUrl?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  maintainerReviewDate?: string;
}

export interface BrandInfo {
  brandName?: string;
  brandDomain?: string;
  brandIconUrl?: string;
  brandLogoUrl?: string;
  brandAssetSource?: string;
  brandColors?: string[];
  brandVerifiedAt?: string;
}

export interface PlatformCompatibility {
  platform: Platform;
  support: PlatformSupport;
  installPath?: string;
  adapterPath?: string;
  verifiedAt?: string;
}

export interface SkillFields {
  skillType?: SkillType;
  skillLevel?: SkillLevel;
  verificationStatus?: VerificationStatus;
  retrievalSources?: string[];
  testedPlatforms?: string[];
  /** The apps that a server supports, where these are not all that can load its config. */
  supportedPlatforms?: string[];
}

/** What npm or PyPI states as the license of a package an entry runs from. */
export interface PackageLicense {
  registry: "npm" | "pypi";
  name: string;
  license: string;
}

/** What an MCP server answered when the weekly check last started or called it. */
export interface ServerCheck {
  answer: "tools" | "starts" | "sign-in";
  checkedAt: string;
  tools?: string[];
  /** About how much context the definitions of its tools take. */
  toolTokens?: number;
  version?: string;
}

export interface RepoStats {
  repository?: string;
  url?: string;
  stars?: number;
  forks?: number;
  /** The last push. */
  updatedAt?: string;
  /** Set when the owner has archived the repository: nobody changes it any more. */
  archived?: boolean;
  /** What GitHub reports: an SPDX ID, NOASSERTION (one it cannot name) or NONE. */
  license?: string;
  appliesTo?: "listing_source_repo" | "upstream_reference" | "directory_repo" | "none";
  label?: string;
}

export type EntryRelationType =
  | "duplicate"
  | "same-project"
  | "collection-member"
  | "complementary"
  | "same-ecosystem"
  | "prerequisite"
  | "works-with"
  | "extends"
  | "alternative"
  | "related";

export interface EntryRelation {
  key: string;
  category: Category;
  slug: string;
  title: string;
  relation: EntryRelationType;
  score: number;
  reasons: string[];
  url: string;
}

export interface EntrySection {
  title: string;
  id: string;
  markdown?: string;
  html?: string;
  codeBlocks?: Array<{ language?: string; code: string }>;
}

export interface Entry extends Provenance, BrandInfo, SkillFields {
  /** Its long texts are left out, see outlineCard(). */
  outline?: true;
  /** What an outline says about the texts that it leaves out. */
  risk?: "low" | "review" | "high";
  access?: string[];
  category: Category;
  slug: string;
  title: string;
  description: string;
  seoTitle?: string;
  seoDescription?: string;
  cardDescription?: string;
  author: string;
  authorProfileUrl?: string;
  tags: string[];
  keywords?: string[];
  platforms: Platform[];
  installType: InstallType;
  installCommand?: string;
  /** Whether `heyclaude-mcp install` writes the files of this entry. */
  installsByCommand?: boolean;
  /** False for what Claude Code has already, such as `/rewind`. */
  installable?: boolean;
  configSnippet?: string;
  fullCopy?: string;
  /**
   * Optional per-harness overrides for install/config/full payloads. When
   * present, the dossier and Peek surface a harness picker; payloads fall back
   * to the top-level fields when a harness has no override.
   */
  harnessVariants?: Partial<
    Record<
      Harness,
      {
        installCommand?: string;
        configSnippet?: string;
        fullCopy?: string;
        note?: string;
      }
    >
  >;
  sourceUrl?: string;
  docsUrl?: string;
  repoUrl?: string;
  trust: TrustLevel;
  source: SourceStatus;
  trustSignals?: EntryTrustSignals;
  repoStats?: RepoStats;
  packageLicenses?: PackageLicense[];
  serverCheck?: ServerCheck;
  /** The packages and addresses of an MCP server, as somebody's settings name it. */
  identifiers?: string[];
  /** Whether other entries link the same repository, or folders of it. */
  sharesRepo?: boolean;
  relatedEntries?: EntryRelation[];
  /** @deprecated Repo stars are source metadata, not listing popularity. */
  stars?: number;
  dateAdded: string;
  reviewed?: boolean;
  claimed?: boolean;
  claimStatus?: ClaimStatus;
  safetyNotes?: string;
  safetyNotesList?: string[];
  privacyNotes?: string;
  privacyNotesList?: string[];
  prerequisites?: string[];
  body?: string;
  bodyHtml?: string;
  sections?: EntrySection[];
  headings?: Array<{ depth: number; text: string; id: string }>;
  codeBlocks?: Array<{ language?: string; code: string }>;
  /** SHA-256 checksum for downloadable package, if any. */
  downloadSha256?: string;
  downloadUrl?: string;
  downloadTrust?: string | null;
  packageVerified?: boolean;
  /** The plugin this entry is offered as in our marketplace, if any. */
  pluginName?: string;
  usageSnippet?: string;
  copySnippet?: string;
  /** Hooks */
  trigger?: HookTrigger;
  /** Commands */
  commandSyntax?: string;
  argumentHint?: string;
  allowedTools?: string[];
  /** Statuslines */
  scriptLanguage?: "bash" | "zsh" | "fish" | "python" | "javascript" | "other";
  scriptBody?: string;
  /** Collections */
  items?: string[];
  installationOrder?: string[];
  estimatedSetupTime?: string;
  difficulty?: string;
  /** Skills/MCP */
  platformCompatibility?: PlatformCompatibility[];
  verifiedAt?: string;
  readingTime?: number;
  difficultyScore?: number;
  hasPrerequisites?: boolean;
  hasTroubleshooting?: boolean;
  hasBreakingChanges?: boolean;
  /**
   * Per-entry search-indexing opt-out (mirrors the registry ContentEntry
   * field). `false` keeps the entry out of the sitemap
   * (isSitemapIndexableEntry), noindexes its detail page, and hides it from
   * the llms.txt surfaces; unset/true means indexable.
   */
  robotsIndex?: boolean;
  websiteUrl?: string;
  pricingModel?: string;
  disclosure?: string;
  applicationCategory?: string;
  operatingSystem?: string;
  harness?: Harness[];
}

export const CATEGORIES: { id: Category; label: string; blurb: string }[] = [
  { id: "agents", label: "Agents", blurb: "Autonomous and semi-autonomous agents" },
  { id: "mcp", label: "MCP servers", blurb: "Model Context Protocol servers and bridges" },
  { id: "skills", label: "Skills", blurb: "Reusable Claude Skills and capability packs" },
  { id: "plugins", label: "Plugins", blurb: "Skills, commands, hooks and servers in one install" },
  { id: "commands", label: "Commands", blurb: "Slash commands for Claude Code and Codex" },
  { id: "hooks", label: "Hooks", blurb: "Pre/post hooks for agent lifecycles" },
  { id: "rules", label: "Rules", blurb: "Editor rules and CLAUDE.md / AGENTS.md presets" },
  { id: "statuslines", label: "Statuslines", blurb: "Status line renderers" },
  { id: "guides", label: "Guides", blurb: "Practical guides and playbooks" },
  { id: "collections", label: "Collections", blurb: "Curated bundles of registry entries" },
  { id: "tools", label: "Tools", blurb: "Commercial tools and integrations" },
];

export const HARNESSES: { id: Harness; label: string }[] = [
  { id: "claude-code", label: "Claude Code" },
  { id: "claude-desktop", label: "Claude Desktop" },
  { id: "cursor", label: "Cursor" },
  { id: "vscode", label: "VS Code" },
  { id: "codex", label: "Codex" },
  { id: "gemini", label: "Gemini" },
  { id: "windsurf", label: "Devin (Windsurf)" },
  { id: "zed", label: "Zed" },
  { id: "aider", label: "Aider" },
  { id: "continue", label: "Continue" },
];

export const TRUST_LABEL: Record<TrustLevel, string> = {
  trusted: "Trusted",
  // The default for a listed entry: public source, not yet maintainer-reviewed.
  review: "Community",
  limited: "Limited",
  blocked: "Blocked",
};

export const TRUST_DETAIL: Record<TrustLevel, string> = {
  trusted: "Reviewed by a maintainer",
  review: "Community listing, not yet reviewed by a maintainer: read the source before installing",
  limited: "Limited: read the safety notes before installing",
  blocked: "Blocked: do not install",
};

export const SOURCE_LABEL: Record<SourceStatus, string> = {
  "source-backed": "Source-backed",
  "first-party": "First-party",
  external: "External",
  unverified: "Unverified",
};

export const PLATFORM_LABEL: Record<Platform, string> = {
  "claude-code": "Claude Code",
  "claude-desktop": "Claude Desktop",
  cursor: "Cursor",
  vscode: "VS Code",
  windsurf: "Devin (Windsurf)",
  codex: "Codex",
  gemini: "Gemini",
  raycast: "Raycast",
  cli: "CLI",
  aider: "Aider",
  zed: "Zed",
  continue: "Continue",
};

export const PLATFORM_SUPPORT_LABEL: Record<PlatformSupport, string> = {
  "native-skill": "Native",
  adapter: "Adapter",
  "manual-context": "Manual",
  unsupported: "Unsupported",
};

export const CLAIM_LABEL: Record<ClaimStatus, string> = {
  unclaimed: "Unclaimed",
  pending: "Claim pending",
  verified: "Claimed",
};

/* -------- Jobs -------- */

export type JobTier = "free" | "standard" | "featured" | "sponsored";
export type JobSourceKind = "official_ats" | "employer_careers" | "employer_submitted";

export interface JobListing {
  slug: string;
  title: string;
  company: string;
  companyUrl?: string;
  location: string;
  isRemote?: boolean;
  isWorldwide?: boolean;
  type: string;
  postedAt: string;
  lastVerifiedAt?: string;
  compensation?: string;
  equity?: string;
  bonus?: string;
  description: string;
  benefits?: string[];
  responsibilities?: string[];
  requirements?: string[];
  labels?: string[];
  applyUrl?: string;
  tier: JobTier;
  sourceKind?: JobSourceKind;
  sourceUrl?: string;
  curationNote?: string;
  featured?: boolean;
  sponsored?: boolean;
}

/* -------- Commercial tools -------- */

export type PricingModel =
  "free" | "freemium" | "paid" | "open-source" | "subscription" | "usage-based" | "contact-sales";
export type Disclosure = "editorial" | "heyclaude_pick" | "affiliate" | "sponsored" | "claimed";

export interface CommercialTool {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  websiteUrl: string;
  affiliateUrl?: string;
  brandName?: string;
  brandDomain?: string;
  brandIconUrl?: string;
  brandAssetSource?: string;
  pricingModel: PricingModel;
  disclosure: Disclosure;
  category: string;
  tags: string[];
  operatingSystem?: string[];
  dateAdded: string;
  featured?: boolean;
  /** Its owner has archived the project's repository. */
  archived?: boolean;
}

/* -------- Integrations -------- */

export type IntegrationKind =
  | "web"
  | "extension"
  | "plugin"
  | "mcp-server"
  | "feed"
  | "adapter"
  | "api"
  | "automation"
  | "package";
export type IntegrationStatus = "live" | "beta" | "read-only";

export interface Integration {
  slug: string;
  name: string;
  tagline: string;
  kind: IntegrationKind;
  tier:
    | "Website"
    | "Automation"
    | "Official extension"
    | "Official plugin"
    | "First-party server"
    | "Public feed"
    | "Adapter"
    | "Public API"
    | "npm package";
  status: IntegrationStatus;
  mark:
    | "heyclaude"
    | "raycast"
    | "mcp"
    | "npm"
    | "cursor"
    | "claude"
    | "rss"
    | "json"
    | "openapi"
    | "github"
    | "zed"
    | "openai"
    | "continue"
    | "aider"
    | "anthropic"
    | "gemini"
    | "vscode"
    | "windsurf";
  bullets: string[];
  primaryAction: { label: string; href: string };
  secondaryAction?: { label: string; href: string };
  version?: string;
  updatedAt?: string;
  install?: { client: string; snippet: string; note?: string }[];
  trustPosture?: string;
  /** Real npm package name for live version chip. */
  npmPackage?: string;
  /** owner/repo for GitHub live stats. */
  githubRepo?: string;
  /** Consumption surface this integration represents (folded into the card). */
  surface?: {
    kind: "web" | "mcp" | "raycast" | "api";
    label: string;
    snippet: string;
  };
}

/* -------- Contributor -------- */

export interface ContributorCategorySummary {
  category: Category;
  count: number;
}

export interface Contributor {
  slug: string;
  handle: string;
  name: string;
  avatarUrl?: string;
  bio?: string;
  github?: string;
  acceptedCount: number;
  reviewedCount?: number;
  sourceSubmissionCount?: number;
  categories?: ContributorCategorySummary[];
}

/* -------- Changelog / artifact contracts -------- */

export type ChangeKind = "added" | "updated" | "removed";

export interface ChangelogEntry {
  date: string;
  kind: ChangeKind;
  ref: string;
  title: string;
  category?: Category;
  hash: string;
}

export interface ChangelogDiffRef {
  category: Category;
  slug: string;
  title: string;
  artifactHash?: string;
}

export interface ChangelogDiff {
  added: ChangelogDiffRef[];
  updated: ChangelogDiffRef[];
  removed: ChangelogDiffRef[];
}

export interface ArtifactContract {
  path: string;
  bytes: number;
  sha256: string;
  builtAt: string;
}
