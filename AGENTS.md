# HeyClaude Agent Instructions

These instructions are for AI coding agents working in this repository. Keep them focused on the actual HeyClaude project, not general coding advice.

## Project Intent

HeyClaude is a curated, GitHub-native directory for Claude and AI workflow resources: agents, MCP servers, skills, plugins, hooks, commands, rules, guides, collections, statuslines, and related tools.

Directory inclusion is free and earned on merit. Free and paid resources follow the same editorial criteria. Sponsorship buys labeled visibility only. It never affects acceptance, organic ranking or trust badges.

## Source Of Truth

- Source content lives under `content/<category>/`.
- Registry schema, validation, submission intake, and risk policy live under `packages/registry/src/`.
- Website/API behavior lives under `apps/web/src/`.
- MCP package behavior lives under `packages/mcp/`.
- `README.md` is generated from `scripts/generate-readme.mjs`.
- Public content submissions are PR-first. The website submit form hands contributors a single-entry PR draft instead of creating GitHub issues.
- Public registry artifacts under `apps/web/public/data/**` and generated source under `apps/web/src/generated/**` are maintainer-owned outputs.

Do not hand-edit generated artifacts unless the task is explicitly maintainer/internal generation work.

## Contribution And Content Policy

- Prefer PR-first content submissions for community UGC.
- Direct content PRs should be focused on exactly one source content entry only.
- Preserve original submitter attribution when converting issues or PRs into real content.
- Read the [listing criteria](README.md#how-we-choose-listings) and [review checklist](docs/submission-queue-ops.md) before any contributor decision. The shared criteria live in `packages/mcp/src/editorial-policy.js`.
- Be selective. An entry has to do a real job, add something to what is listed, show a real run, install as written and be honest about access, cost and data. Agents review with [the reviewing skill](.claude/skills/reviewing-submissions/SKILL.md) and propose. They post, approve, merge and close nothing before a maintainer says so.
- Judge the workflow, operator and evidence. Paid SaaS, subscriptions, credits, crypto, web3, trading and finance are eligible. Never require a free tier, a minimum star count or an existing sponsorship.
- Ask for clarification on borderline cases. Request concrete changes for fixable gaps. Decline demonstrated referral, affiliate or cashback funnels, spam and thin promotion. Keep placements, jobs and claims in their separate website forms.
- Check the actual output and destination for affiliate links, referral codes and rewards. The same rule covers sponsored placements and existing listings. A vendor’s ordinary fees or an unrelated partner program do not disqualify an otherwise eligible workflow.
- Do not accept community-submitted ZIP/MCPB hosting requests.
- Local `/downloads/...` artifacts are maintainer-built convenience packages only, with checksums and package trust metadata after review.
- Do not mark `packageVerified: true` for community packages unless maintainers have verified the artifact and source path.

## Safety And Privacy Metadata

Use the fields for their intended purpose:

- `prerequisites`: setup requirements a user must satisfy first.
- `safetyNotes`: execution, install, permissions, destructive actions, background workers, network access, or account-write behavior.
- `privacyNotes`: local files, logs, credentials, telemetry, third-party data handling, retention, or user-data exposure.
- `disclosure`: commercial/tool listing disclosure, not runtime safety notes.

Risk-bearing hooks, MCP servers, skills, plugins, commands, and statuslines should disclose meaningful safety/privacy behavior.

## Automation Boundaries

- Maintainers decide every PR. Before approving a run or merging, audit the full diff at the current head SHA. Repeat on each push. Never run contributor code on the host.
- Read prior reviews and author replies. Verify claims against sources and a working example. Never push to or edit another contributor’s PR. Leave a specific, polite comment for each decision.
- Check native GitHub validation and the reviewed SHA before a manual merge. A green check alone establishes no editorial verdict.
- Automation must never auto-merge.
- Public issue events must not trigger write-scoped import PR creation.
- Do not run, install, or execute untrusted submitted code in privileged workflows.
- `pull_request_target` workflows must read fork PR files through GitHub APIs and must not checkout or execute fork code.

## README And Generated Output

For README changes, edit `scripts/generate-readme.mjs`, regenerate `README.md`, and update `tests/readme-generation.test.ts` when expectations change.

Keep the awesome-list catalog entries intact unless the task explicitly changes content. The README opening, badges, link groups, and bottom embeds can be redesigned, but the generated category counts and content listings must stay complete.

## Validation

Run the narrowest relevant checks first, then broaden when a change touches shared behavior.

Common checks:

```sh
pnpm validate:content:strict
pnpm validate:packages
pnpm scan:packages
pnpm test:submission-pr-first
pnpm test:registry-artifacts
pnpm validate:raycast-feed
pnpm validate:openapi
pnpm test:mcp
pnpm build
git diff --check
```

README changes:

```sh
pnpm generate:readme
pnpm validate:readme
pnpm exec vitest run tests/readme-generation.test.ts tests/submission-workflows.test.ts
pnpm build
git diff --check
```

Submission/API changes:

```sh
pnpm validate:openapi
pnpm exec vitest run tests/submission-api.test.ts tests/api-contracts.test.ts tests/api-router-security.test.ts
pnpm test:submission-pr-first
pnpm build
git diff --check
```

### Test coverage gate

`pnpm test:coverage` runs the full Vitest suite with v8 coverage and writes an
lcov report to `coverage/lcov.info`. Coverage is scoped to the source the node
suite actually exercises (the `registry`/`mcp` packages, web `lib`/`data`/`types`,
and build scripts); React components and routes are out of scope because they
are not run under the node environment.

**Coverage gating is owned by Codecov, not a vitest threshold.** The `coverage`
workflow (`.github/workflows/coverage.yml`) runs on code changes only (never
content-only PRs/pushes) and uploads the lcov report. Codecov posts two statuses
per `codecov.yml`: `codecov/patch` (coverage of the PR diff, `target: 70%`) and
`codecov/project` (`target: auto`, base-relative). Both are **ENFORCING**
(`informational: false`) — a PR whose changed lines fall below the 70% patch
target, or that regresses project coverage beyond its 1% threshold, posts a
FAILING status. `target: auto` on `project` compares each PR against its own
base commit, so merging one PR never moves the bar under other open PRs — the
cross-PR churn we had with the old global vitest threshold ratchet (now
removed). The coverage run is kept off the required `validate-web` lane because
v8 instrumentation is slow; `validate-web` still runs the plain `pnpm test`.

## PR Hygiene

- Use Conventional Commit-style PR titles, for example `feat(submissions): add contributor preflight`.
- Link tracking issues with `Closes #...` when the PR fully resolves them; use `Refs #...` for umbrella issues.
- Keep generated artifact churn out of external contributor PRs.
- Keep platform/code changes separate from individual content imports.
- Do not overclaim Gittensor rewards. Say the repo is listed on Gittensor and that eligibility/rewards follow Gittensor's current rules.

## Communication

Be direct and specific. State what changed, what was validated, and what remains blocked. Cite the observed issue and what would resolve it. Keep private details out of public comments.
