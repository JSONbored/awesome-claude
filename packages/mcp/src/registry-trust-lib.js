import { SITE_URL } from "./platforms.js";
import { publicUrlHostname } from "./public-url-lib.js";
import { unique } from "./registry-collection-lib.js";
import { notes } from "./registry-response-lib.js";
import {
  entryClaimStatusValue,
  entryPackageTrustValue,
  entrySourceStatusValue,
  entrySourceUrls,
} from "./search-ranking.js";

// Deterministic, disclosure-only trust signals. Each signal reflects whether a
// piece of trust metadata is present, NOT whether the entry is safe. Coverage
// is metadata completeness, never a safety verdict or install approval.
export const TRUST_SIGNAL_KEYS = [
  "source-available",
  "repo-url",
  "documentation-url",
  "trusted-package",
  "package-checksum",
  "safety-notes",
  "privacy-notes",
  "review-provenance",
];

export function entryCanonicalUrl(entry) {
  return (
    entry.canonicalUrl ||
    entry.url ||
    `${SITE_URL}/entry/${entry.category}/${entry.slug}`
  );
}

export function sourceHost(value) {
  return publicUrlHostname(String(value || "").trim());
}

// Match artifacts-lib `externalGithubUrl`: the directory always stamps a
// self-referential github.com/JSONbored/awesome-claude link that is not a
// real external source for trust / "verify canonical source" recommendations.
function externalGithubUrl(entry) {
  return entry.githubUrl &&
    !String(entry.githubUrl).includes("github.com/JSONbored/awesome-claude")
    ? entry.githubUrl
    : "";
}

export function entrySourceHosts(entry) {
  // Hosts must come from the same URL field list as `source.status`
  // (`entrySourceUrls` / `ENTRY_SOURCE_URL_FIELDS`) so the two signals cannot
  // disagree for a single entry.
  return entrySourceUrls(entry).map(sourceHost).filter(Boolean);
}

// The entry detail carries githubStars, githubForks and repoUpdatedAt; the
// search index carries the same numbers as repoStats. Read either.
function repoSignal(entry, field, statsField, type) {
  if (typeof entry[field] === type) return entry[field];
  const value = entry.repoStats?.[statsField];
  return typeof value === type ? value : null;
}

export function sourceSummary(entry) {
  return {
    repoUrl: entry.repoUrl || externalGithubUrl(entry) || "",
    documentationUrl: entry.documentationUrl || "",
    downloadUrl: entry.downloadUrl || "",
    sourceHosts: unique(entrySourceHosts(entry)),
    githubStars: repoSignal(entry, "githubStars", "stars", "number"),
    githubForks: repoSignal(entry, "githubForks", "forks", "number"),
    repoUpdatedAt:
      repoSignal(entry, "repoUpdatedAt", "updatedAt", "string") || null,
    repoArchived: repoSignal(entry, "repoArchived", "archived", "boolean"),
    downloadTrust: entry.downloadTrust || null,
  };
}

export const ARCHIVED_SOURCE =
  "The owner has archived the source repository, so bugs and security holes are no longer fixed there. Look for a successor first.";

export function entryTrustRecommendations(entry) {
  const recommendations = [];
  const safetyNotes = notes(entry.safetyNotes);
  const privacyNotes = notes(entry.privacyNotes);
  const packageTrust = entryPackageTrustValue(entry);
  const source = sourceSummary(entry);

  if (source.repoArchived) recommendations.push(ARCHIVED_SOURCE);
  if (!source.repoUrl && !source.documentationUrl) {
    recommendations.push(
      "Verify a canonical source before relying on this entry.",
    );
  }
  if (packageTrust === "external") {
    recommendations.push(
      "Review the upstream package source and checksum before installing.",
    );
  }
  if (entry.downloadUrl && packageTrust !== "first-party") {
    recommendations.push(
      "Treat the download as external unless maintainers have rebuilt and verified it.",
    );
  }
  if (!safetyNotes.length && !entry.trustSignals?.hasSafetyNotes) {
    recommendations.push(
      "No structured safety notes are present; inspect commands and permissions manually.",
    );
  }
  if (!privacyNotes.length && !entry.trustSignals?.hasPrivacyNotes) {
    recommendations.push(
      "No structured privacy notes are present; review file, credential, telemetry, and network behavior manually.",
    );
  }
  return unique(recommendations).slice(0, 6);
}

export function entryTrustSummary(entry) {
  const safetyNotes = notes(entry.safetyNotes);
  const privacyNotes = notes(entry.privacyNotes);
  const source = sourceSummary(entry);
  const packageTrust = entryPackageTrustValue(entry);
  const claimStatus = entryClaimStatusValue(entry);
  return {
    source: {
      status: entrySourceStatusValue(entry),
      repoUrl: source.repoUrl,
      documentationUrl: source.documentationUrl,
      sourceHosts: source.sourceHosts,
      githubStars: source.githubStars,
      githubForks: source.githubForks,
      repoUpdatedAt: source.repoUpdatedAt,
      ...(source.repoArchived ? { repoArchived: true } : {}),
    },
    package: {
      downloadUrl: source.downloadUrl,
      downloadTrust: packageTrust,
      packageVerified: Boolean(
        entry.packageVerified || entry.trustSignals?.packageVerified,
      ),
      checksum:
        entry.checksum ||
        entry.packageChecksum ||
        entry.downloadSha256 ||
        entry.skillPackage?.sha256 ||
        "",
    },
    disclosures: {
      safetyNotes,
      privacyNotes,
      // The search index carries only the trustSignals flags, not the notes
      // themselves, so an entry summarised from it still reports its notes.
      hasSafetyNotes:
        safetyNotes.length > 0 || Boolean(entry.trustSignals?.hasSafetyNotes),
      hasPrivacyNotes:
        privacyNotes.length > 0 || Boolean(entry.trustSignals?.hasPrivacyNotes),
    },
    review: {
      claimStatus,
      reviewedBy: entry.reviewedBy || "",
      reviewedAt: entry.reviewedAt || "",
      submittedBy: entry.submittedBy || "",
      sourceSubmissionUrl: entry.sourceSubmissionUrl || "",
    },
    recommendations: entryTrustRecommendations(entry),
  };
}

export function entryTrustSignalCoverage(entry) {
  const trust = entryTrustSummary(entry);
  const present = [];
  if (trust.source.status === "available") present.push("source-available");
  if (trust.source.repoUrl) present.push("repo-url");
  if (trust.source.documentationUrl) present.push("documentation-url");
  if (
    trust.package.downloadTrust === "first-party" ||
    trust.package.packageVerified
  ) {
    present.push("trusted-package");
  }
  if (trust.package.checksum) present.push("package-checksum");
  if (trust.disclosures.hasSafetyNotes) present.push("safety-notes");
  if (trust.disclosures.hasPrivacyNotes) present.push("privacy-notes");
  if (trust.review.reviewedBy || trust.review.claimStatus === "verified") {
    present.push("review-provenance");
  }
  const presentSet = new Set(present);
  const presentOrdered = TRUST_SIGNAL_KEYS.filter((key) => presentSet.has(key));
  const missing = TRUST_SIGNAL_KEYS.filter((key) => !presentSet.has(key));
  return {
    score: presentOrdered.length,
    max: TRUST_SIGNAL_KEYS.length,
    present: presentOrdered,
    missing,
  };
}
