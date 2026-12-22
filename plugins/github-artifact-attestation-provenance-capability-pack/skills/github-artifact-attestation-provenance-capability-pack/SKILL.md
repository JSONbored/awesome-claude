---
name: github-artifact-attestation-provenance-capability-pack
description: "Expert skill for reviewing GitHub Artifact Attestations, release artifact digests, workflow provenance, OIDC boundaries, and public release evidence before an AI agent recommends or publishes build outputs. Use this skill before publishing or endorsing release artifacts that should be tied to GitHub Actions provenance."
metadata:
  author: "JSONbored"
  source: https://heyclau.de/entry/skills/github-artifact-attestation-provenance-capability-pack
---

# GitHub Artifact Attestation Provenance Capability Pack Skill

## Knowledge Freshness

This capability pack is based on GitHub Artifact Attestation and OIDC
documentation checked on 2026-06-05. Use the current GitHub docs and CLI help for
command syntax, supported artifact types, and policy behavior.

## Retrieval Sources

- https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations
- https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/using-artifact-attestations-to-establish-provenance-for-builds
- https://docs.github.com/en/actions/reference/security/oidc
- https://github.com/github/docs

## Core Workflow

1. Inventory the release artifact, package, checksum, repository, workflow run,
   commit SHA, ref, release tag, and distribution channel.
2. Confirm the build workflow generated the artifact and attestation in a
   trusted GitHub Actions context.
3. Verify the artifact with the expected owner and repository using GitHub CLI.
4. Compare the verification output to the release evidence: subject digest,
   builder identity, workflow, repository, commit, and ref.
5. Check for mismatches: renamed artifacts, local rebuilds, copied binaries,
   wrong repository, untrusted fork workflow, or stale release notes.
6. Produce a public-safe provenance summary and a private maintainer note for
   anything that should not be disclosed.
7. Block release recommendation when provenance is missing, mismatched, or only
   asserted in prose.

## Capability Scope

- GitHub Artifact Attestation evidence review
- Release artifact digest and filename verification
- Workflow provenance and OIDC boundary review
- Release-note provenance wording
- AI-assisted release recommendation guardrails
- Privacy-safe summary of verification results

## Required Inputs

- Artifact path and digest
- Repository owner/name and expected release tag
- Workflow run or build provenance evidence
- Commit SHA and ref
- Local or remote artifact location used for verification

## Production Rules

- Do not treat a filename, release note, or maintainer claim as proof of provenance.
- Do not verify a different artifact from the one users download.
- Do not ignore a repository, workflow, digest, commit, or ref mismatch.
- Do not paste private verification logs into public comments.
- Keep vulnerability scanning, malware review, and install trust as separate gates.
- Require exact commands or reproducible evidence for the final release decision.

## Output Contract

1. Artifact inventory and digest.
2. Verification command and result.
3. Provenance fields: repository, workflow, ref, commit, subject digest.
4. Blocking mismatches or missing evidence.
5. Public-safe release wording.
6. Follow-up checks outside attestation scope.

## Safety and Privacy

- Artifact attestation verification confirms provenance for a digest, not malware safety, runtime behavior, dependency health, or install trust.
- Do not approve a release when the verified repository, workflow, ref, subject digest, or commit does not match the artifact being distributed.
- Keep OIDC and workflow-permission review separate from ordinary release-note editing.
- Verification evidence can expose repository names, workflow names, internal release timing, commit SHAs, artifact names, and runner metadata.
- Public comments should summarize verification without pasting private URLs, unpublished release notes, or internal environment details.
