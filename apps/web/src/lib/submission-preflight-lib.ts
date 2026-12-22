import { parseGitHubRepoUrl } from "@heyclaude/registry/source-repo";
import { canonicalizeSourceUrl } from "@heyclaude/registry/source-url";
import type { analyzeSubmissionDraftRisk } from "@heyclaude/registry/submission-risk";

import type { DirectoryEntry } from "@/lib/content.server";
import { siteConfig } from "@/lib/site";

type SubmissionRisk = ReturnType<typeof analyzeSubmissionDraftRisk>;
type ClassificationWarning = NonNullable<SubmissionRisk["classificationWarnings"]>[number];

/**
 * Pick out the "missing safety notes" and "missing privacy notes" classification
 * warnings (if present) from a submission draft's risk analysis. Each is
 * `undefined` when the corresponding warning was not raised.
 */
export function missingNoteWarnings(risk: SubmissionRisk): {
  safety: ClassificationWarning | undefined;
  privacy: ClassificationWarning | undefined;
} {
  const warnings = risk.classificationWarnings ?? [];
  const safety = warnings.find((item) => item.id === "missing_safety_notes");
  const privacy = warnings.find((item) => item.id === "missing_privacy_notes");
  return { safety, privacy };
}

export const TOOL_LISTING_FORM_URL = "https://heyclau.de/tools/submit";

export type DuplicateCandidate = {
  key: string;
  category: string;
  slug: string;
  title: string;
  url: string;
  reasons: string[];
  reasonLabels: string[];
};

export type PreflightIssue = {
  code: string;
  message: string;
};

export type PreflightRouteSuggestion =
  "route_away" | "fix_required" | "manual_review" | "submit_pr";

const DUPLICATE_REASON_LABELS = {
  slug: "same slug",
  source_url: "same source",
  title: "same title",
  similar_title: "similar title",
  same_repo: "same GitHub repository",
  same_host: "same source host",
} as const;

const COMMON_SOURCE_HOSTS = new Set([
  "bitbucket.org",
  "github.com",
  "gitlab.com",
  "marketplace.visualstudio.com",
  "npmjs.com",
  "pypi.org",
  "raw.githubusercontent.com",
]);

const TITLE_STOP_WORDS = new Set(["and", "for", "mcp", "server", "the", "tool", "with"]);

export function normalizePreflightText(value: unknown) {
  return String(value ?? "").trim();
}

export function normalizeComparablePreflightText(value: unknown) {
  return normalizePreflightText(value).toLowerCase().replace(/\s+/g, " ");
}

export function duplicateReasonLabels(reasons: string[]) {
  return reasons.map((reason) => {
    if (Object.hasOwn(DUPLICATE_REASON_LABELS, reason)) {
      return DUPLICATE_REASON_LABELS[reason as keyof typeof DUPLICATE_REASON_LABELS];
    }
    return reason;
  });
}

function hostOf(canonical: string) {
  // Quicker than URL, for the thousands of addresses that are read at the start.
  const plain = /^https:\/\/([a-z0-9.-]+)\//.exec(canonical)?.[1];
  try {
    return (plain ?? new URL(canonical).hostname).replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function titleWords(value: unknown) {
  return new Set(
    normalizeComparablePreflightText(value)
      .split(/[^a-z0-9]+/i)
      .map((word) => word.trim())
      .filter((word) => word.length > 2 && !TITLE_STOP_WORDS.has(word)),
  );
}

export function isSimilarSubmissionTitle(submittedTitle: string, entryTitle: string) {
  const submitted = normalizeComparablePreflightText(submittedTitle);
  const existing = normalizeComparablePreflightText(entryTitle);
  if (!submitted || !existing || submitted === existing) return false;
  return similarWords(titleWords(submitted), titleWords(existing));
}

function similarWords(submitted: Set<string>, existing: Set<string>) {
  if (submitted.size < 2 || existing.size < 2) return false;
  const smaller = submitted.size < existing.size ? submitted : existing;
  const larger = smaller === submitted ? existing : submitted;
  let shared = 0;
  for (const word of smaller) {
    if (larger.has(word)) shared++;
  }
  return shared >= 2 && shared / smaller.size >= 0.6;
}

function sourceProfile(values: unknown[]) {
  const canonicalUrls = new Set<string>();
  const hosts = new Set<string>();
  const githubRepos = new Set<string>();

  for (const value of new Set(values)) {
    if (!value) continue;
    // A folder of a repository is the same one on each of its branches.
    const canonical = canonicalizeSourceUrl(value).replace(
      /^(https:\/\/github\.com\/[^/]+\/[^/]+\/(?:tree|blob))\/[^/]+/,
      "$1/HEAD",
    );
    if (canonical) canonicalUrls.add(canonical);

    const host = hostOf(canonical);
    if (host && !COMMON_SOURCE_HOSTS.has(host)) hosts.add(host);

    const repo = !host || host === "github.com" ? parseGitHubRepoUrl(canonical || value) : null;
    if (repo) githubRepos.add(repo.url.toLowerCase());
  }

  return { canonicalUrls, hosts, githubRepos };
}

function intersects(left: Set<string>, right: Set<string>) {
  for (const value of left) {
    if (right.has(value)) return true;
  }
  return false;
}

export function submittedSourceValues(fields: Record<string, unknown>) {
  return [
    fields.github_url,
    fields.docs_url,
    fields.source_url,
    fields.download_url,
    fields.website_url,
  ];
}

export function submittedSourceUrls(fields: Record<string, unknown>) {
  return submittedSourceValues(fields).map(canonicalizeSourceUrl).filter(Boolean);
}

export function entrySourceValues(entry: DirectoryEntry) {
  return [
    entry.repoUrl,
    entry.githubUrl,
    entry.documentationUrl,
    entry.docsUrl,
    entry.sourceUrl,
    entry.packageUrl,
    entry.repositoryUrl,
    entry.websiteUrl,
    entry.downloadUrl,
    ...(entry.sourceUrls ?? []),
    ...(entry.retrievalSources ?? []),
    ...(entry.trustSignals?.sourceUrls ?? []),
  ];
}

// Cache only profiles of published entries. Draft fields never enter this cache.
// The array belongs to one immutable build and is shared by the startup and request paths.
type PreparedEntry = {
  entry: DirectoryEntry;
  title: string;
  words: Set<string>;
  profile: ReturnType<typeof sourceProfile>;
};
const preparedDirectories = new WeakMap<readonly DirectoryEntry[], PreparedEntry[]>();

export function prepareDuplicateEntries(entries: readonly DirectoryEntry[]) {
  const cached = preparedDirectories.get(entries);
  if (cached) return cached;
  const prepared = entries.map((entry) => ({
    entry,
    title: normalizeComparablePreflightText(entry.title),
    words: titleWords(entry.title),
    profile: sourceProfile(entrySourceValues(entry)),
  }));
  preparedDirectories.set(entries, prepared);
  return prepared;
}

export function findDuplicateCandidates(params: {
  entries: DirectoryEntry[];
  fields: Record<string, unknown>;
  category: string;
  slug: string;
}) {
  const title = normalizeComparablePreflightText(params.fields.name || params.fields.title || "");
  const words = titleWords(title);
  const submittedProfile = sourceProfile(submittedSourceValues(params.fields));
  const blockers: DuplicateCandidate[] = [];
  const related: DuplicateCandidate[] = [];

  for (const {
    entry,
    title: existingTitle,
    words: existingWords,
    profile,
  } of prepareDuplicateEntries(params.entries)) {
    const reasons: string[] = [];
    if (params.category && params.slug) {
      if (entry.category === params.category && entry.slug === params.slug) {
        reasons.push("slug");
      }
    }

    if (title && existingTitle === title) {
      reasons.push("title");
    } else if (title && similarWords(words, existingWords)) {
      reasons.push("similar_title");
    }

    if (intersects(submittedProfile.canonicalUrls, profile.canonicalUrls))
      reasons.push("source_url");
    if (intersects(submittedProfile.githubRepos, profile.githubRepos)) reasons.push("same_repo");
    if (intersects(submittedProfile.hosts, profile.hosts)) reasons.push("same_host");
    if (!reasons.length) continue;
    // A common host can match many entries. Keep exact duplicates visible even
    // when they appear after the first five related entries in catalog order.
    const candidates =
      reasons.includes("slug") || reasons.includes("source_url") ? blockers : related;
    if (candidates.length === 5) continue;
    candidates.push({
      key: `${entry.category}:${entry.slug}`,
      category: entry.category,
      slug: entry.slug,
      title: entry.title,
      url: entry.canonicalUrl || `${siteConfig.url}/entry/${entry.category}/${entry.slug}`,
      reasons,
      reasonLabels: duplicateReasonLabels(reasons),
    });
  }

  return [...blockers, ...related].slice(0, 5);
}

export function preflightBlocker(code: string, message: string): PreflightIssue {
  return { code, message };
}

export function preflightWarning(code: string, message: string): PreflightIssue {
  return { code, message };
}

export function buildPreflightIssues(params: {
  validationSkipped: boolean;
  validationErrors: string[];
  duplicates: DuplicateCandidate[];
  sourceGateSummary?: string | undefined;
  sourceGateStatus?: string | undefined;
  missingSafetySummary?: string | undefined;
  missingPrivacySummary?: string | undefined;
}) {
  const blockers: PreflightIssue[] = [];
  const warnings: PreflightIssue[] = [];

  if (params.validationSkipped) {
    blockers.push(
      preflightBlocker(
        "unsupported_category",
        "Choose one of the supported HeyClaude submission categories.",
      ),
    );
  }

  for (const error of params.validationErrors) {
    blockers.push(preflightBlocker("schema_invalid", error));
  }

  for (const duplicate of params.duplicates) {
    if (duplicate.reasons.includes("slug") || duplicate.reasons.includes("source_url")) {
      const labels = duplicateReasonLabels(
        duplicate.reasons.filter((reason) => reason === "slug" || reason === "source_url"),
      ).join(", ");
      blockers.push(
        preflightBlocker("duplicate_existing", `Likely duplicate of ${duplicate.key}: ${labels}.`),
      );
    }
  }

  for (const duplicate of params.duplicates) {
    if (duplicate.reasons.includes("title")) {
      warnings.push(
        preflightWarning(
          "possible_duplicate_title",
          `Existing entry uses the same title: ${duplicate.key}.`,
        ),
      );
    }
    const relatedReasons = duplicate.reasons.filter(
      (reason) => !["slug", "source_url", "title"].includes(reason),
    );
    if (relatedReasons.length) {
      warnings.push(
        preflightWarning(
          "possible_duplicate_existing",
          `Possible related existing entry ${duplicate.key}: ${duplicateReasonLabels(relatedReasons).join(", ")}.`,
        ),
      );
    }
  }

  if (params.sourceGateStatus && params.sourceGateStatus !== "pass") {
    warnings.push(
      preflightWarning(
        "source_needs_review",
        params.sourceGateSummary || "Add a canonical GitHub, docs, or source URL.",
      ),
    );
  }

  if (params.missingSafetySummary) {
    warnings.push(preflightWarning("missing_safety_notes", params.missingSafetySummary));
  }
  if (params.missingPrivacySummary) {
    warnings.push(preflightWarning("missing_privacy_notes", params.missingPrivacySummary));
  }

  return { blockers, warnings };
}

export function resolvePreflightRouteSuggestion(params: {
  toolListingRequired?: boolean | undefined;
  blockers: PreflightIssue[];
  policyDecision?: string | undefined;
  riskTier?: string | undefined;
}): PreflightRouteSuggestion {
  if (params.toolListingRequired) {
    return "route_away";
  }
  if (params.blockers.length) return "fix_required";
  if (
    params.policyDecision === "maintainer_review" ||
    params.riskTier === "high" ||
    params.riskTier === "critical"
  ) {
    return "manual_review";
  }
  return "submit_pr";
}

export function buildSubmissionPrPreview(
  draft: { title: string; body: string },
  category: string,
  slug: string,
) {
  return {
    title: draft.title,
    targetPath: category && slug ? `content/${category}/${slug}.mdx` : "",
    branchHint: category && slug ? `heyclaude/submit-${category}-${slug}` : "",
    baseRef: siteConfig.submissionBaseRef,
    body: draft.body,
  };
}

export function normalizePreflightError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }
  return { message: String(error) };
}
