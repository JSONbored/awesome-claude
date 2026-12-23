/**
 * Pure trust posture and install-risk helpers.
 *
 * This module derives factual trust reasons, severity summaries, and install-risk
 * verdicts from registry entry metadata. Nothing here touches the network — given
 * the same entry fields the output is deterministic.
 *
 * The public surface (`trust.ts` / `@/lib/trust`) re-exports everything below so
 * existing imports stay unchanged.
 */

import { scanDangerousShellPatterns } from "@heyclaude/registry/command-safety";

import { sourceLink } from "@/lib/source-citations-lib";
import type { Entry } from "@/types/registry";

export type TrustSeverity = "ok" | "info" | "warning" | "blocker";

export interface TrustReason {
  id: string;
  severity: TrustSeverity;
  label: string;
  detail: string;
  /** Section anchor on /quality explaining the check. */
  docHref?: string;
  /** External source link (repo, package, signature). */
  sourceHref?: string;
  sourceLabel?: string;
}

const isFresh = (iso?: string, days = 60) => {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  return Date.now() - t < days * 86_400_000;
};

export function getTrustReasons(entry: Entry): TrustReason[] {
  const reasons: TrustReason[] = [];

  // Trust posture
  reasons.push({
    id: "trust-level",
    severity:
      entry.trust === "trusted"
        ? "ok"
        : entry.trust === "review"
          ? "warning"
          : entry.trust === "limited"
            ? "warning"
            : "blocker",
    label: `Trust posture: ${entry.trust}`,
    detail:
      entry.trust === "trusted"
        ? "Reviewed by a maintainer and source-checked."
        : entry.trust === "review"
          ? "Read the source before installing. Surface-level review only."
          : entry.trust === "limited"
            ? "Limited support — small surface, infrequent updates, or narrow review."
            : "Blocked from automatic install. Do not run without human review.",
    docHref: "/quality#trust-levels",
  });

  // Source provenance
  reasons.push({
    id: "source",
    severity:
      entry.source === "first-party"
        ? "ok"
        : entry.source === "source-backed"
          ? "ok"
          : entry.source === "external"
            ? "info"
            : "warning",
    label: `Source: ${entry.source}`,
    detail:
      entry.source === "first-party"
        ? "Published by the original maintainer."
        : entry.source === "source-backed"
          ? "Has a public repository and visible commit history."
          : entry.source === "external"
            ? "The listing links documentation or a website, and no repository. Check who publishes it."
            : "No source repository linked. Treat as unverified.",
    docHref: "/quality#source-provenance",
    sourceHref: entry.sourceUrl ?? entry.repoUrl,
    sourceLabel: sourceLink(entry)?.label === "Source repository" ? "Repository" : undefined,
  });

  // Reviewer attribution
  reasons.push({
    id: "reviewed",
    severity: entry.reviewed ? "ok" : "warning",
    label: entry.reviewed ? "Maintainer-reviewed" : "No maintainer review on record",
    detail: entry.reviewed
      ? "A maintainer signed off on the metadata."
      : "A maintainer accepted this entry, but no review of its metadata is recorded.",
    docHref: "/quality#maintainer-review",
  });

  // Safety notes
  reasons.push({
    id: "safety",
    severity: entry.safetyNotes || entry.safetyNotesList?.length ? "ok" : "warning",
    label:
      entry.safetyNotes || entry.safetyNotesList?.length
        ? "Safety notes present"
        : "Safety notes missing",
    detail:
      entry.safetyNotes ||
      (entry.safetyNotesList ?? []).join(" ") ||
      "No safety notes provided. Risk-bearing categories should declare what they execute and which paths they touch.",
    docHref: "/quality#safety-notes",
  });

  // Privacy notes
  reasons.push({
    id: "privacy",
    severity: entry.privacyNotes || entry.privacyNotesList?.length ? "ok" : "info",
    label:
      entry.privacyNotes || entry.privacyNotesList?.length
        ? "Privacy notes present"
        : "Privacy notes missing",
    detail:
      entry.privacyNotes ||
      (entry.privacyNotesList ?? []).join(" ") ||
      "No privacy notes provided. Verify before sending sensitive data through this resource.",
    docHref: "/quality#privacy-notes",
  });

  // Checksum
  if (entry.downloadUrl || entry.downloadSha256) {
    reasons.push({
      id: "checksum",
      severity: entry.downloadSha256 ? "ok" : "warning",
      label: entry.downloadSha256 ? "Package checksum recorded" : "No package checksum",
      detail: entry.downloadSha256
        ? `SHA-256 ${entry.downloadSha256.slice(0, 16)}… pinned for this release.`
        : "Downloads are not pinned to a SHA-256 — cannot verify byte-for-byte integrity.",
      docHref: "/quality#integrity",
    });
  }

  // Package verification
  if (entry.packageVerified !== undefined) {
    reasons.push({
      id: "package-verified",
      severity: entry.packageVerified ? "ok" : "warning",
      label: entry.packageVerified ? "Package verified" : "Package not verified",
      detail: entry.packageVerified
        ? "Maintainers checked package metadata and the source path for this release."
        : "Published package was not cross-checked against the source repo.",
      docHref: "/quality#integrity",
    });
  }

  // Command safety scan
  const commandText = [
    entry.installCommand,
    entry.configSnippet,
    entry.usageSnippet,
    entry.copySnippet,
    entry.scriptBody,
  ]
    .filter(Boolean)
    .join("\n");
  if (commandText) {
    const matches = scanDangerousShellPatterns(commandText);
    reasons.push({
      id: "command-safety",
      severity: matches.length ? "warning" : "ok",
      label: matches.length
        ? `${matches.length} high-risk shell pattern${matches.length === 1 ? "" : "s"} flagged`
        : "No high-risk shell patterns detected",
      detail: matches.length
        ? `Automated scan of install/config text flagged: ${matches.join(", ")}. Review before running.`
        : "Automated scan of install/config text found no known destructive or remote-exec patterns. Advisory only — not a sandbox or a safety guarantee.",
      docHref: "/quality#safety-notes",
    });
  }

  // Prerequisites
  if (entry.prerequisites?.length) {
    reasons.push({
      id: "prereqs",
      severity: "info",
      label: `${entry.prerequisites.length} prerequisite${entry.prerequisites.length === 1 ? "" : "s"}`,
      detail: entry.prerequisites.join(" · "),
    });
  }

  // Freshness. Only a recorded check counts as verification: reviewedAt falls back to the date of the
  // last content change, which nobody verified.
  const verifiedAt = entry.brandVerifiedAt ?? entry.maintainerReviewDate ?? entry.verifiedAt;
  if (verifiedAt) {
    reasons.push({
      id: "freshness",
      severity: isFresh(verifiedAt) ? "ok" : "warning",
      label: isFresh(verifiedAt) ? "Recently verified" : "Stale verification",
      detail: `Last verified ${verifiedAt}. We flag entries that haven't been re-checked in 60 days.`,
      docHref: "/quality#freshness",
    });
  } else if (entry.reviewedAt) {
    reasons.push({
      id: "freshness",
      severity: "info",
      label: `Updated ${entry.reviewedAt.slice(0, 10)}`,
      detail: "Date of the last content change. No verification date is recorded for this entry.",
      docHref: "/quality#freshness",
    });
  }

  return reasons;
}

export function summarizeTrust(reasons: TrustReason[]) {
  const counts = { ok: 0, info: 0, warning: 0, blocker: 0 };
  for (const r of reasons) counts[r.severity]++;
  return counts;
}

export type InstallRisk = "low" | "review" | "high";

/**
 * Derive a single install-risk verdict from trust reasons.
 * - high: any blocker, or trust=blocked
 * - review: any warning, or trust !== trusted
 * - low: source-backed or first-party with no warnings
 */
export function installRiskLevel(entry: Entry): InstallRisk {
  if (entry.risk) return entry.risk;
  const reasons = getTrustReasons(entry);
  const counts = summarizeTrust(reasons);
  if (counts.blocker > 0 || entry.trust === "blocked") return "high";
  if (counts.warning > 0 || entry.trust !== "trusted") return "review";
  return "low";
}

export const INSTALL_RISK_LABEL: Record<InstallRisk, string> = {
  low: "Low risk",
  review: "Review first",
  high: "High risk",
};

export const INSTALL_RISK_DETAIL: Record<InstallRisk, string> = {
  low: "Source-backed and reviewed. Standard caution still applies.",
  review: "Open the source and read safety notes before installing.",
  high: "Do not install without human review.",
};
