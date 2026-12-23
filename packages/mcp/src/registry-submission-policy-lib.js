/**
 * Pure MCP submission policy envelope.
 *
 * Static maintainer review and artifact policy live here. Runtime handlers
 * stay in `registry.js`.
 */
import { editorialPolicy } from "./editorial-policy.js";
import { MCP_PUBLIC_POLICY } from "./registry-tools-lib.js";

/**
 * Build the submission.policy tool envelope.
 *
 * @returns {{
 *   ok: true,
 *   publicPolicy: typeof MCP_PUBLIC_POLICY,
 *   reviewModel: Record<string, unknown>,
 *   artifactPolicy: Record<string, unknown>,
 *   submissionGuidance: string[],
 * }}
 */
export function buildSubmissionPolicyEnvelope() {
  return {
    ok: true,
    publicPolicy: MCP_PUBLIC_POLICY,
    reviewModel: {
      prFirst: true,
      maintainerReviewRequired: true,
      autoMerge: "disabled",
      autoMergeRequires: [],
      mutatingAutomationOwner: "none",
    },
    artifactPolicy: {
      communityHostedArchivesAllowed: false,
      communityZipHostingAllowed: false,
      communityMcpbHostingAllowed: false,
      maintainerBuiltDownloadsOnly: true,
      firstPartyDownloadsRequireVerification: true,
    },
    submissionGuidance: [
      "Use source-backed or copyable-content submissions for community content.",
      "Do not request public HeyClaude /downloads hosting for community ZIP/MCPB artifacts.",
      "Add safety_notes when a submission runs code, writes externally, uses permissions, or starts background workers.",
      "Add privacy_notes when a submission reads local files, logs, credentials, telemetry, or third-party user data.",
      editorialPolicy.standard,
      editorialPolicy.bar,
      editorialPolicy.quality,
      editorialPolicy.evidence,
      editorialPolicy.sponsorship,
      editorialPolicy.review,
      ...editorialPolicy.examples.map(
        ({ submission, decision, guidance }) =>
          `${submission} — ${decision}. ${guidance}`,
      ),
    ],
  };
}

export const SUBMISSION_POLICY_ENVELOPE = buildSubmissionPolicyEnvelope();
