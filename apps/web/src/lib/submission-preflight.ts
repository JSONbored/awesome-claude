import { configProblem } from "@heyclaude/mcp/draft-config";
import { buildSubmissionPrDraft, validateSubmission } from "@heyclaude/registry/submission";
import { analyzeSubmissionDraftRisk } from "@heyclaude/registry/submission-risk";

import { getDirectoryEntries } from "@/lib/content.server";
import {
  buildPreflightIssues,
  buildSubmissionPrPreview,
  findDuplicateCandidates,
  missingNoteWarnings,
  normalizePreflightError,
  normalizePreflightText,
  resolvePreflightRouteSuggestion,
  TOOL_LISTING_FORM_URL,
} from "@/lib/submission-preflight-lib";

export async function buildSubmissionPreflight(fields: Record<string, unknown>) {
  const draft = buildSubmissionPrDraft({
    ...fields,
    submitted_via: "website-preflight",
  });
  const validation = validateSubmission({
    title: draft.title,
    body: draft.body,
  });
  const risk = analyzeSubmissionDraftRisk(
    {
      title: draft.title,
      body: draft.body,
      author: "website-preflight",
    },
    validation,
  );
  const category = normalizePreflightText(validation.category || risk.subject?.category);
  const slug = normalizePreflightText(validation.fields?.slug || risk.subject?.slug);
  // Duplicate checks read the immutable directory. Live repository statistics
  // would add D1 reads and replace the entries prepared at Worker startup.
  const entries = await getDirectoryEntries({ includeRepoSignals: false }).catch((error) => {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "warn",
        event: "submissions.preflight.directory_entries_failed",
        error: normalizePreflightError(error),
      }),
    );
    return [];
  });
  const duplicates = findDuplicateCandidates({
    entries,
    fields: validation.fields || fields,
    category,
    slug,
  });
  const noteWarnings = missingNoteWarnings(risk);
  const sourceGate = risk.policyMatrix?.source;
  const { blockers, warnings } = buildPreflightIssues({
    validationSkipped: Boolean(validation.skipped),
    validationErrors: validation.errors || [],
    duplicates,
    sourceGateStatus: sourceGate?.status,
    sourceGateSummary: sourceGate?.summary,
    missingSafetySummary: noteWarnings.safety?.summary,
    missingPrivacySummary: noteWarnings.privacy?.summary,
  });

  if (category === "mcp") {
    const problem = configProblem(normalizePreflightText(fields.config_snippet));
    if (problem) blockers.push({ code: "mcp_config", message: problem });
  }
  for (const flag of risk.reviewFlags ?? []) {
    if (flag.id === "referral_incentive_review") {
      warnings.push({
        code: flag.id,
        message:
          "Share a redacted result and direct links. Listings and tool results must be free of affiliate links, referral codes and cashback offers.",
      });
    }
    if (flag.id === "metered_relay_review") {
      warnings.push({
        code: flag.id,
        message:
          "Identify the gateway operator, who receives requests and which calls incur charges.",
      });
    }
    if (flag.id === "financial_or_identity_sensitive") {
      warnings.push({
        code: flag.id,
        message:
          "Explain sensitive data access, permissions and any authority to sign or move funds. Use a redacted example.",
      });
    }
  }

  const routeSuggestion = resolvePreflightRouteSuggestion({
    toolListingRequired: validation.toolListingRequired,
    blockers,
    policyDecision: risk.policyDecision,
    riskTier: risk.riskTier,
  });

  const response = {
    ok: true,
    valid: routeSuggestion === "submit_pr",
    routeSuggestion,
    category,
    slug,
    schema: {
      ok: validation.ok,
      skipped: validation.skipped,
      errors: validation.errors || [],
      warnings: validation.warnings || [],
      fields: validation.fields || {},
    },
    risk: {
      tier: risk.riskTier,
      policyDecision: risk.policyDecision,
      policyMatrix: risk.policyMatrix || {},
      reviewFlags: risk.reviewFlags || [],
      classificationWarnings: risk.classificationWarnings || [],
    },
    expectedNotes: {
      safety: Boolean(noteWarnings.safety),
      privacy: Boolean(noteWarnings.privacy),
      reasons: [noteWarnings.safety?.detail, noteWarnings.privacy?.detail].filter(Boolean),
    },
    blockers,
    warnings,
    duplicates,
    nextAction:
      routeSuggestion === "route_away"
        ? {
            label: "Open the standalone tool listing form",
            url: TOOL_LISTING_FORM_URL,
          }
        : routeSuggestion === "fix_required"
          ? {
              label: "Fix blockers before opening a submission",
            }
          : routeSuggestion === "manual_review"
            ? {
                label: "Prepare a single-entry PR with extra source and safety context",
              }
            : {
                label: "Prepare a single-entry content PR",
              },
  };
  return routeSuggestion === "submit_pr"
    ? { ...response, prPreview: buildSubmissionPrPreview(draft, category, slug) }
    : response;
}
