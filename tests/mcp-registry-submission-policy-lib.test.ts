import { describe, expect, it } from "vitest";

import { MCP_PUBLIC_POLICY } from "../packages/mcp/src/registry-tools-lib.js";
import {
  SUBMISSION_POLICY_ENVELOPE,
  buildSubmissionPolicyEnvelope,
} from "../packages/mcp/src/registry-submission-policy-lib.js";

describe("registry-submission-policy-lib buildSubmissionPolicyEnvelope", () => {
  it("returns ok envelope with public policy", () => {
    const envelope = buildSubmissionPolicyEnvelope();
    expect(envelope.ok).toBe(true);
    expect(envelope.publicPolicy).toEqual(MCP_PUBLIC_POLICY);
  });
  it("SUBMISSION_POLICY_ENVELOPE matches builder", () => {
    expect(SUBMISSION_POLICY_ENVELOPE).toEqual(buildSubmissionPolicyEnvelope());
  });
  it("requires maintainer review", () => {
    expect(
      buildSubmissionPolicyEnvelope().reviewModel.maintainerReviewRequired,
    ).toBe(true);
    expect(buildSubmissionPolicyEnvelope().reviewModel.prFirst).toBe(true);
  });
  it("disallows community zip/mcpb hosting", () => {
    const policy = buildSubmissionPolicyEnvelope().artifactPolicy;
    expect(policy.communityZipHostingAllowed).toBe(false);
    expect(policy.communityMcpbHostingAllowed).toBe(false);
    expect(policy.maintainerBuiltDownloadsOnly).toBe(true);
  });
  it("submissionGuidance includes keyword 0", () => {
    const guidance =
      buildSubmissionPolicyEnvelope().submissionGuidance.join(" ");
    expect(guidance).toContain("source-backed");
  });
  it("submissionGuidance includes keyword 1", () => {
    const guidance =
      buildSubmissionPolicyEnvelope().submissionGuidance.join(" ");
    expect(guidance).toContain("ZIP/MCPB");
  });
  it("submissionGuidance includes keyword 2", () => {
    const guidance =
      buildSubmissionPolicyEnvelope().submissionGuidance.join(" ");
    expect(guidance).toContain("safety_notes");
  });
  it("submissionGuidance includes keyword 3", () => {
    const guidance =
      buildSubmissionPolicyEnvelope().submissionGuidance.join(" ");
    expect(guidance).toContain("privacy_notes");
  });
  it("submissionGuidance includes keyword 4", () => {
    const guidance =
      buildSubmissionPolicyEnvelope().submissionGuidance.join(" ");
    expect(guidance).toContain("No free tier");
  });
  it("publishes the listing criteria and requires an explicit merge", () => {
    const envelope = buildSubmissionPolicyEnvelope();
    expect(envelope.reviewModel.autoMerge).toBe("disabled");
    expect(envelope.reviewModel.autoMergeRequires).toEqual([]);
    expect(envelope.reviewModel.mutatingAutomationOwner).toBe("none");
    expect(envelope.publicPolicy.readOnly).toBe(true);
    const guidance = envelope.submissionGuidance.join(" ");
    expect(guidance).toContain("Maintainers review every entry");
    expect(guidance).toContain("referral funnels");
    expect(guidance).toContain("in listings, ads and tool results");
    expect(guidance).toContain("do not accept commissions");
    expect(guidance).toContain("trust badges");
  });
});
