/**
 * Pure MDX content-entry builders and field normalizers.
 *
 * This module holds the deterministic layer that turns MDX frontmatter/body
 * into registry entry objects (download trust, provenance, platform
 * compatibility, and section metadata). Nothing here touches the network —
 * given the same inputs the output is byte-stable.
 *
 * The public package surface (`content-builder.js` /
 * `@heyclaude/registry/content-builder`) re-exports everything below so
 * existing imports stay unchanged.
 */
import path from "node:path";

import {
  deriveSeoFields,
  extractCodeBlocks,
  extractHeadings,
  extractSections,
  inferSectionBooleans,
  inferStructuredFields,
  normalizeBody,
} from "./content-schema.js";
import { buildBrandAssetMetadata } from "./brand-assets.js";
import { claudeInstallCommand } from "./claude-add-command-lib.js";
import { parseGitHubRepoUrl } from "./source-repo.js";
import { isPublicHttpUrl } from "./source-url.js";
import { parseSafeFrontmatter } from "./frontmatter.js";
import { normalizePlatforms } from "./platforms.js";
import { nameSecretVariables } from "./secret-variables-lib.js";

export const DEFAULT_DIRECTORY_REPO_URL =
  "https://github.com/JSONbored/awesome-claude";

export function buildGitHubUrl(filePath, repoRoot) {
  const relative = path.relative(repoRoot, filePath).replaceAll(path.sep, "/");
  return `${DEFAULT_DIRECTORY_REPO_URL}/blob/main/${relative}`;
}

export function parseGitHubRepo(repoUrl) {
  // Delegate to the shared canonical parser (handles www., the scp/SSH short
  // form, and the git+/git:// schemes). The registry preserves owner/repo case
  // in its dedup key, so derive the key here rather than in the shared parser.
  const parsed = parseGitHubRepoUrl(repoUrl);
  if (!parsed) return null;

  const { owner, repo, url } = parsed;
  return { owner, repo, key: `${owner}/${repo}`, url };
}

export function normalizeDownloadUrl(downloadUrl) {
  if (!downloadUrl) return "";
  return String(downloadUrl);
}

export function normalizeDateAdded(value) {
  if (!value) return undefined;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const normalized = String(value).trim();
  const isoMatch = normalized.match(/^\d{4}-\d{2}-\d{2}/);
  return isoMatch?.[0] ?? normalized;
}

export function normalizeTextField(value) {
  const normalized = String(value ?? "").trim();
  return normalized || undefined;
}

export function normalizeStringList(value) {
  if (!Array.isArray(value)) return undefined;
  const items = value.map((item) => String(item || "").trim()).filter(Boolean);
  return items.length ? items : undefined;
}

export function normalizeDateTimeField(value) {
  const normalized = normalizeTextField(value);
  if (!normalized) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? normalized : new Date(parsed).toISOString();
}

export function normalizePositiveInteger(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function normalizeClaimStatus(value) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  return ["unclaimed", "pending", "verified"].includes(normalized)
    ? normalized
    : undefined;
}

export function buildProvenanceFields(data = {}) {
  return {
    submittedBy: normalizeTextField(data.submittedBy),
    submittedByUrl: normalizeTextField(data.submittedByUrl),
    submittedAt: normalizeDateTimeField(data.submittedAt),
    sourceSubmissionNumber: normalizePositiveInteger(
      data.sourceSubmissionNumber,
    ),
    sourceSubmissionUrl: normalizeTextField(data.sourceSubmissionUrl),
    importPrNumber: normalizePositiveInteger(data.importPrNumber),
    importPrUrl: normalizeTextField(data.importPrUrl),
    reviewedBy: normalizeTextField(data.reviewedBy),
    reviewedAt: normalizeDateTimeField(data.reviewedAt),
    claimStatus: normalizeClaimStatus(data.claimStatus),
    claimedBy: normalizeTextField(data.claimedBy),
    claimedByUrl: normalizeTextField(data.claimedByUrl),
    claimedAt: normalizeDateTimeField(data.claimedAt),
  };
}

export function isFirstPartyPackage(data = {}) {
  return data.packageVerified === true;
}

export function isLocalDownloadUrl(downloadUrl) {
  return String(downloadUrl || "").startsWith("/downloads/");
}

export function localDownloadSourcePath(downloadUrl, contentRoot) {
  const normalized = String(downloadUrl || "");
  if (normalized.startsWith("/downloads/skills/")) {
    return path.join(contentRoot, "skills", path.basename(normalized));
  }

  if (normalized.startsWith("/downloads/mcp/")) {
    return path.join(contentRoot, "mcp", path.basename(normalized));
  }

  return null;
}

export function buildDefaultSkillPlatformCompatibility(data, inferred) {
  const verifiedAt =
    inferred.verifiedAt || normalizeDateAdded(data.dateAdded) || "";
  const slug = String(data.slug || "skill").trim() || "skill";
  return [
    {
      platform: "Claude",
      supportLevel: "native-skill",
      installPath: ".claude/skills/<skill-name>/SKILL.md",
      verifiedAt,
    },
    {
      platform: "Codex",
      supportLevel: "native-skill",
      installPath: ".agents/skills/<skill-name>/SKILL.md",
      verifiedAt,
    },
    {
      platform: "Windsurf",
      supportLevel: "native-skill",
      installPath:
        ".devin/skills/<skill-name>/SKILL.md, .agents/skills/<skill-name>/SKILL.md or the legacy .windsurf/skills/<skill-name>/SKILL.md",
      verifiedAt,
    },
    {
      platform: "Gemini",
      supportLevel: "native-skill",
      installPath:
        ".gemini/skills/<skill-name>/SKILL.md or .agents/skills/<skill-name>/SKILL.md",
      verifiedAt,
    },
    {
      platform: "Cursor",
      supportLevel: "native-skill",
      installPath: ".cursor/skills/<skill-name>/SKILL.md",
      adapterPath: `/data/skill-adapters/cursor/${slug}.mdc`,
      verifiedAt,
    },
    {
      platform: "Generic AGENTS",
      supportLevel: "manual-context",
      installPath: "AGENTS.md or tool-specific context file",
      verifiedAt,
    },
  ];
}

export function normalizePlatformCompatibility(value, data, inferred) {
  if (Array.isArray(value) && value.length) {
    return value
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        return {
          platform: String(item.platform || "").trim(),
          supportLevel: String(item.supportLevel || "").trim(),
          installPath: String(item.installPath || "").trim(),
          adapterPath: item.adapterPath ? String(item.adapterPath) : undefined,
          verifiedAt: item.verifiedAt ? String(item.verifiedAt) : undefined,
        };
      })
      .filter((item) => item?.platform && item.supportLevel);
  }

  return buildDefaultSkillPlatformCompatibility(data, inferred);
}

export function buildContentEntryFromMdx(params) {
  const {
    category,
    fileName,
    filePath,
    source,
    repoRoot,
    contentRoot,
    contentUpdatedAt,
    getLocalDownloadSha256 = () => null,
  } = params;
  const { data, content } = parseSafeFrontmatter(source);
  const body = normalizeBody(content, category);
  const headings = extractHeadings(body);
  const codeBlocks = extractCodeBlocks(body);
  const sections = extractSections(body);
  const inferred = inferStructuredFields(data, body, category);
  const supported =
    category === "mcp" && Array.isArray(data.supportedPlatforms)
      ? normalizePlatforms(data.supportedPlatforms)
      : undefined;
  const inClaudeCode = supported?.includes("claude-code") ?? true;
  const sectionFlags = inferSectionBooleans(body);
  const repoUrl = inferred.repoUrl ? String(inferred.repoUrl) : "";
  const githubRepo = parseGitHubRepo(repoUrl);
  const title = String(data.title ?? fileName.replace(/\.mdx$/, ""));
  const description = String(data.description ?? "");
  const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];
  const seo = deriveSeoFields(
    {
      ...data,
      title,
      description,
      tags,
      cardDescription: inferred.cardDescription,
    },
    category,
  );
  const downloadUrl = normalizeDownloadUrl(
    data.downloadUrl ? String(data.downloadUrl) : "",
  );
  const localDownloadPath = isLocalDownloadUrl(downloadUrl)
    ? localDownloadSourcePath(downloadUrl, contentRoot)
    : null;
  const firstPartyPackage = isFirstPartyPackage(data);
  const downloadTrust = downloadUrl
    ? localDownloadPath && firstPartyPackage
      ? "first-party"
      : "external"
    : null;
  const downloadSha256 = localDownloadPath
    ? getLocalDownloadSha256(localDownloadPath)
    : null;
  const brandAssets = buildBrandAssetMetadata(
    {
      ...data,
      title,
      websiteUrl: data.websiteUrl ? String(data.websiteUrl) : undefined,
    },
    {
      allowWebsiteFallback: category === "tools",
      allowAliasFallback: true,
    },
  );
  // A server's settings name the variable that holds a key. The note that says
  // so goes by the config, so the other snippet names no others.
  const [configSnippet, named] =
    category === "mcp"
      ? [inferred.configSnippet, inferred.copySnippet].map(nameSecretVariables)
      : [inferred.configSnippet, inferred.copySnippet];
  const variables = String(named ?? "").match(/\$\{\w+\}/g) ?? [];
  const copySnippet = variables.every((name) => configSnippet?.includes(name))
    ? named
    : inferred.copySnippet;
  const prerequisites = normalizeStringList(data.prerequisites);
  const safetyNotes = normalizeStringList(data.safetyNotes);
  const privacyNotes = normalizeStringList(data.privacyNotes);

  return {
    category,
    slug: String(data.slug ?? fileName.replace(/\.mdx$/, "")),
    title,
    description,
    seoTitle: seo.seoTitle || undefined,
    seoDescription: seo.seoDescription || undefined,
    author: data.author ? String(data.author) : undefined,
    authorProfileUrl: data.authorProfileUrl
      ? String(data.authorProfileUrl)
      : undefined,
    dateAdded: normalizeDateAdded(data.dateAdded),
    contentUpdatedAt:
      data.contentUpdatedAt || contentUpdatedAt
        ? String(data.contentUpdatedAt || contentUpdatedAt)
        : undefined,
    ...buildProvenanceFields(data),
    tags,
    keywords: seo.keywords,
    readingTime:
      typeof data.readingTime === "number" ? data.readingTime : undefined,
    difficultyScore:
      typeof data.difficultyScore === "number"
        ? data.difficultyScore
        : undefined,
    documentationUrl: data.documentationUrl
      ? String(data.documentationUrl)
      : undefined,
    docsUrl: data.docsUrl ? String(data.docsUrl) : undefined,
    sourceUrl: data.sourceUrl ? String(data.sourceUrl) : undefined,
    packageUrl: data.packageUrl ? String(data.packageUrl) : undefined,
    repositoryUrl: data.repositoryUrl ? String(data.repositoryUrl) : undefined,
    sourceUrls: Array.isArray(data.sourceUrls)
      ? data.sourceUrls
          .map(String)
          .map((value) => value.trim())
          .filter(Boolean)
      : undefined,
    websiteUrl: data.websiteUrl ? String(data.websiteUrl) : undefined,
    ...brandAssets,
    affiliateUrl:
      category === "tools" && data.affiliateUrl
        ? String(data.affiliateUrl)
        : undefined,
    pricingModel: data.pricingModel ? String(data.pricingModel) : undefined,
    disclosure: data.disclosure ? String(data.disclosure) : undefined,
    applicationCategory: data.applicationCategory
      ? String(data.applicationCategory)
      : undefined,
    operatingSystem: data.operatingSystem
      ? String(data.operatingSystem)
      : undefined,
    cardDescription: inferred.cardDescription || undefined,
    installable: inferred.installable,
    installCommand:
      (category === "mcp" && inferred.installable !== false && inClaudeCode
        ? claudeInstallCommand(inferred.installCommand, configSnippet)
        : inferred.installCommand) || undefined,
    usageSnippet: inferred.usageSnippet || undefined,
    copySnippet: copySnippet || undefined,
    configSnippet: configSnippet || undefined,
    commandSyntax:
      inferred.commandSyntax ||
      (data.commandSyntax ? String(data.commandSyntax) : undefined),
    argumentHint: data.argumentHint ? String(data.argumentHint) : undefined,
    allowedTools: Array.isArray(data.allowedTools)
      ? data.allowedTools.map(String)
      : undefined,
    scriptLanguage: inferred.scriptLanguage || undefined,
    scriptBody: inferred.scriptBody || undefined,
    trigger: inferred.trigger || undefined,
    items: Array.isArray(data.items)
      ? data.items.map((item) => ({
          slug: String(item.slug),
          category: String(item.category),
        }))
      : undefined,
    installationOrder: Array.isArray(data.installationOrder)
      ? data.installationOrder.map(String)
      : undefined,
    estimatedSetupTime: data.estimatedSetupTime
      ? String(data.estimatedSetupTime)
      : undefined,
    difficulty: data.difficulty ? String(data.difficulty) : undefined,
    skillType: inferred.skillType || undefined,
    skillLevel: inferred.skillLevel || undefined,
    verificationStatus: inferred.verificationStatus || undefined,
    verifiedAt: inferred.verifiedAt || undefined,
    retrievalSources:
      Array.isArray(inferred.retrievalSources) &&
      inferred.retrievalSources.length
        ? inferred.retrievalSources
        : undefined,
    testedPlatforms:
      Array.isArray(inferred.testedPlatforms) && inferred.testedPlatforms.length
        ? inferred.testedPlatforms
        : undefined,
    supportedPlatforms: supported,
    prerequisites,
    safetyNotes,
    privacyNotes,
    hasPrerequisites:
      typeof data.hasPrerequisites === "boolean"
        ? data.hasPrerequisites
        : Boolean(prerequisites?.length) || sectionFlags.hasPrerequisites,
    hasTroubleshooting:
      typeof data.hasTroubleshooting === "boolean"
        ? data.hasTroubleshooting
        : sectionFlags.hasTroubleshooting,
    hasBreakingChanges:
      typeof data.hasBreakingChanges === "boolean"
        ? data.hasBreakingChanges
        : undefined,
    robotsIndex:
      typeof data.robotsIndex === "boolean" ? data.robotsIndex : undefined,
    robotsFollow:
      typeof data.robotsFollow === "boolean" ? data.robotsFollow : undefined,
    packageVerified:
      typeof data.packageVerified === "boolean"
        ? data.packageVerified
        : undefined,
    downloadUrl,
    skillPackage:
      category === "skills" && downloadUrl
        ? {
            format: "agent-skill",
            entrypoint: "SKILL.md",
            downloadUrl,
            sha256: downloadSha256,
          }
        : undefined,
    platformCompatibility:
      category === "skills"
        ? normalizePlatformCompatibility(
            data.platformCompatibility,
            data,
            inferred,
          )
        : undefined,
    downloadTrust,
    downloadSha256,
    body,
    sections: sections.map((section) => ({
      title: section.title,
      id: section.id,
      markdown: section.markdown,
      codeBlocks: extractCodeBlocks(section.markdown),
    })),
    headings,
    codeBlocks,
    filePath: path.relative(repoRoot, filePath).replaceAll(path.sep, "/"),
    githubUrl: buildGitHubUrl(filePath, repoRoot),
    // GitHub repos get the canonical owner/repo-derived URL; any other public
    // http(s) repo (GitLab, sourcehut, self-hosted) keeps its validated raw URL
    // instead of being discarded to null. isPublicHttpUrl mirrors the schema's
    // own repoUrl validator, and the `repoUrl &&` guard keeps an absent repo
    // null (isPublicHttpUrl treats an empty string as valid-optional).
    repoUrl:
      githubRepo?.url ?? (repoUrl && isPublicHttpUrl(repoUrl) ? repoUrl : null),
    githubStars: null,
    githubForks: null,
    repoUpdatedAt: null,
  };
}
