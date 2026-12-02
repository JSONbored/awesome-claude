# PR-First Submission Gate Operations

HeyClaude content submissions are PR-first. Public contributors submit exactly
one raw `content/<category>/<slug>.mdx` entry through the website GitHub App flow
or by opening a direct single-entry PR. They should not edit README, generated
registry artifacts, public data, workflows, scripts, package metadata, or
multiple entries.

Public GitHub issue creation is disabled for content intake. The old public
issue queue/import/stale-management scripts are not part of the supported
submission path; website submissions must go through the private submission gate
and GitHub PRs.

The private maintainer gate owns final submission decisions: label immediately,
review, post one stable marker comment, then `merge`, `close`, `manual`, or
`ignore`. For single-file content PRs, the gate
is intentionally one-shot and slightly aggressive: ambiguity usually closes the
PR with a public reason so the contributor can resubmit cleanly.

## Labels

- `submission-under-review`: the private worker accepted the webhook and queued
  a serialized review job.
- `submission-manual-review`: potentially useful, but source, provenance,
  package, credentials, safety, or category-fit risk needs maintainer judgment.
- `submission-closed-by-gate`: the worker closed a hard failure or
  route-away submission.
- `submission-merged-by-gate`: the worker approved and merged a passing
  one-file content PR after public checks and private review.

## Policy Matrix

Schema validity is only the first gate. Final decisions also consider:

- `category`: whether the entry belongs in the selected registry category.
- `source`: canonical source, docs, repository, package, or project truth.
- `duplicates`: existing registry entries, prior rejected submissions, and open
  queue state.
- `package`: installer, archive, local download, and package verification risk.
- `provenance`: original submitter attribution and import ownership.
- `capability`: auth, local data, external writes, destructive behavior,
  payments, malware, or background automation.
- `quality`: public copy hygiene, useful detail, non-promo tone, and generated
  artifact scope.

Public preflight only returns broad hints: `submit_pr`, `fix_required`,
`route_away`, or `manual_review`. Private corpus scoring and acceptance
thresholds stay outside the public repo.

## Cloudflare Gate

The gate Worker is not deployed, and its code (`apps/submission-gate`) is no
longer in this repo. With no gate URL configured, the website `/submit` flow
hands the contributor a single-entry PR draft, and maintainers review content
PRs directly against the labels, policy matrix and fallback checklist in this
document.

## Automation

- Website `/submit` runs public preflight, then posts a draft to the private
  Worker. If the Worker is configured, the contributor continues through GitHub
  App user auth and the gate creates or updates a user-fork branch and PR.
- Webhook review starts when a PR targets the configured content gate base ref,
  currently `main`.
- The Worker applies `submission-under-review` immediately, enqueues one job per
  PR, and updates one stable marker comment.
- The review job waits for configured required validation, currently
  `validate-content` and Superagent. Pending validation keeps the PR in
  `validation_pending`, updates the marker comment, and sets a retry time.
  Failed validation gets one terminal comment and closes. Green source
  validation is the only path into private corpus review.
- Accepted one-file content PRs are merged directly. Generated artifacts are
  build-time outputs and are not committed in contributor PRs.
- `close` is for spam, promo/listing attempts, duplicates, unsupported
  categories, generated-artifact tampering, unsafe package/install patterns,
  missing source of truth, protected-field edits, or non-content PRs.
- `manual` is rare and reserved for Superagent/private-review outages, merge
  failures after retries, or genuinely close high-risk calls.

## Review Fallback Checklist

Maintainer review must not depend on CodeRabbit being present. For content-only
PRs, especially `content(mcp): ...` submissions where CodeRabbit is intentionally
skipped by title policy, use the HeyClaude gate marker comment as the primary
review surface and verify the remaining public signals before merging or
closing.

When CodeRabbit is skipped, rate-limited, unavailable, or clean-but-incomplete:

- Read the stable `<!-- heyclaude-submission-gate -->` comment first. Trust
  `gate-comment-v5` only when it names the changed file, category, validation
  results, source reachability, duplicate review, safety/privacy coverage, and
  deterministic source evidence or equivalent provenance.
- Check required CI independently. A CodeRabbit skip or clean review does not
  override a failed `validate-content`, Superagent, package scan, registry
  contract test, or required PR gate.
- Check Gittensory as advisory context for linked-issue/no-issue rationale,
  duplicate/overlap clusters, review burden, and Gittensor contributor context.
  Gittensory does not replace the HeyClaude content gate verdict.
- Confirm linked-issue policy. Contributor-lane content PRs should close or
  reference a concrete issue when one exists. Direct maintainer-lane additions
  may be valid with an explicit no-issue rationale in the PR body.
- Confirm focused diff scope. Accepted content submissions stay to one raw
  `content/<category>/<slug>.mdx` file; generated artifacts, README, workflows,
  scripts, package files, downloads, and multiple content entries remain out of
  contributor PR scope.

Gate comments should be concrete. For closures, the public comment must name the
blocking validation or metadata gap, say whether a fresh clean PR is appropriate,
and identify what evidence needs to change. Avoid generic resubmission loops
that do not tell contributors whether the problem was CI, source truth,
duplicate risk, generated-artifact scope, unsafe package/install behavior, or
missing safety/privacy metadata.

For accepted content-only MCP PRs with CodeRabbit skipped, preserve the review
evidence that mattered in the gate comment or PR body: validation checks, source
reachability, duplicate check, safety/privacy notes, deterministic source hash
or equivalent provenance, and generated-artifact scope.

## Legacy Issue Intake

Issue-based content intake is retired. If an old submission issue is still open,
close it with the PR-first resubmission route or convert it manually into a
normal one-file content PR. Do not reintroduce public issue import, stale issue
management, or queue mutation workflows.

## Promotion Criteria

- Zero actions outside content-gate scope.
- No false auto-closes in regression fixtures or live batches.
- Stable marker comments, labels, branches, and PRs across repeated events.
- Successful direct merge for accepted one-file content PRs.
- Clean validation before private review and merge.
- `main` remains protected; only passing single-file content PRs can be merged by
  the maintainer gate.
