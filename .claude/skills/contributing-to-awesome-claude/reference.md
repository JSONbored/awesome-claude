# awesome-claude (HeyClaude) contribution — deep reference

Exhaustive tables and detail behind `SKILL.md`. Read the section you need. All commands run
from the repo root unless noted. Bootstrap:

```sh
git clone https://github.com/<you>/awesome-claude && cd awesome-claude   # fork first if external
corepack enable
corepack prepare pnpm@11.1.3 --activate
pnpm install --frozen-lockfile
```

---

## 1. Contribution paths

One source entry per community PR. Keep code, workflows, tests and generated
outputs separate. A linked issue is optional.

## 2. Maintainer review

Read `AGENTS.md`, the listing criteria in `README.md` and the decision checklist in
`docs/submission-queue-ops.md` before reviewing a submission. A real paid or
financial integration is eligible. Ask about ambiguous claims before deciding.

## 3. Validation commands — pulled verbatim from AGENTS.md

**Common checks** (general platform/code change):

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

**README changes** (`scripts/generate-readme.mjs` or anything affecting generated counts/
listings):

```sh
pnpm generate:readme
pnpm validate:readme
pnpm exec vitest run tests/readme-generation.test.ts tests/submission-workflows.test.ts
pnpm build
git diff --check
```

**Submission/API changes:**

```sh
pnpm validate:openapi
pnpm exec vitest run tests/submission-api.test.ts tests/api-contracts.test.ts tests/api-router-security.test.ts
pnpm test:submission-pr-first
pnpm build
git diff --check
```

**A direct content PR** (CONTRIBUTING.md's narrower path — you do not need the platform
suite above):

```sh
pnpm install --frozen-lockfile
pnpm validate:content:strict
```

Do not run `generate:readme` / `generate:openapi` or commit build output for a one-file
content submission — the website/API/Raycast/LLM/MCP/route artifacts are generated during
CI/build/deploy from the accepted source content.

If you changed categories or submission fields as a maintainer/platform contributor, also
run:

```sh
pnpm generate:readme
pnpm generate:openapi
```

---

## 4. Codecov — the real (enforcing) coverage gate

Confirmed live in `codecov.yml`:

```yaml
coverage:
  status:
    project:
      default:
        target: auto
        threshold: 1%
        informational: false
        if_ci_failed: ignore
        only_pulls: false
    patch:
      default:
        target: 70%
        threshold: 5%
        informational: false
        if_ci_failed: ignore
        only_pulls: true
```

- **`codecov/patch`: `target: 70%`, `threshold: 5%`, `informational: false`.** A PR whose
  changed lines fall below 70% coverage posts a **FAILING** status (not report-only).
- **`codecov/project`: `target: auto`, `threshold: 1%`, `informational: false`.** Compares
  each PR against its own base commit — merging one PR never moves the bar under other
  open PRs (this replaced an older global vitest-threshold ratchet that caused cross-PR
  churn). A real coverage regression beyond 1% posts a FAILING status.
- Coverage is uploaded by `.github/workflows/coverage.yml`, which runs on **code changes
  only** — never on content-only PRs/pushes.
- **Ignored paths** (`codecov.yml`'s own `ignore:` list): `tests`, `**/*.test.ts`,
  `**/*.config.ts`, `apps/web/src/generated`, `apps/web/public/data`, `integrations`.
- The `coverage` workflow is deliberately kept off the required `validate-web` lane
  (v8 instrumentation is slow); `validate-web` runs the plain `pnpm test` instead. Branch
  protection should require the GitHub Actions `coverage` check, not Codecov's
  provider-specific status names directly.
- **Measure locally with `pnpm test:coverage`** (full Vitest suite, v8 coverage,
  `coverage/lcov.info`). Coverage is scoped to what the node suite actually exercises —
  the `registry`/`mcp` packages, web `lib`/`data`/`types`, and build scripts. React components/routes are out of scope (not run under the node environment).

This is a real, live-verified change from an earlier "informational (report-only)" posture
— if you find older notes or memory claiming Codecov here is report-only, they are stale;
trust the `codecov.yml` values above.

---

## 5. Linked-issue policy — OPTIONAL here, unlike gittensory/metagraphed

This is the detail most likely to get imported wrong by an agent working across the whole
JSONbored gittensory-gate family. Contrast:

| Repo | `linkedIssuePolicy` | Gate mode | Practical effect |
|---|---|---|---|
| **JSONbored/awesome-claude** (this repo) | `optional` (`.gittensory.yml`) | `gate.linkedIssue: advisory` | A PR with no linked issue is **fine** — CONTRIBUTING.md says so explicitly. No auto-close for a missing/ineligible linked issue. |
| JSONbored/gittensory | `preferred`/required depending on repo scoring | Deterministic **hard rule** | Linking an owner-assigned / maintainer-only / ineligible issue **auto-closes** the contributor PR. |
| JSONbored/metagraphed | Similar hard-rule posture to gittensory | Deterministic **hard rule** | Same auto-close behavior on an ineligible linked issue. |

CONTRIBUTING.md's exact language for this repo: *"Filing your own issue and then opening a
PR that resolves it is welcome, and a PR with no linked issue is fine — neither is
farming."* The only thing that **is** against policy is multi-account farming (one account
opens an issue, a different account you also control "resolves" it to inflate credit) —
that's a conduct violation with cross-repo enforcement, not a linked-issue technicality.

**Do not** carry gittensory/metagraphed's stricter mandatory-linked-issue rule into
awesome-claude — it is not this repo's policy and is not documented anywhere in this repo
as a requirement.

---

## 6. Content-PR-specific pitfalls (from CONTRIBUTING.md, SCHEMA.md, SUBMISSION_EXAMPLES.md)

- **Scope:** one `content/<category>/<slug>.mdx` file per PR. Multiple entries, or content
  bundled with platform changes, is out of scope for the automated content path.
- **Do not edit** (external content PRs): `README.md`, `apps/web/public/data/**`,
  `apps/web/src/generated/**`, `apps/web/src/routeTree.gen.ts`,
  `apps/web/public/downloads/**`. Maintainer automation regenerates all of these.
- **Source-backing:** canonical source/docs/repo/package URLs; no affiliate, referral, or
  tracking links. Don't use the awesome-claude repo itself as a placeholder `repoUrl` for
  an unrelated resource.
- **`description` vs `cardDescription`:** `description` is a concise, truthful summary —
  not a feature dump.
- **Safety/privacy metadata is field-typed, not generic:**
  - `prerequisites` — setup requirements only.
  - `safetyNotes` — execution, install risk, permissions, destructive actions, background
    workers, network access, account-write behavior.
  - `privacyNotes` — local files, logs, credentials, telemetry, third-party data handling,
    retention, user-data exposure.
  - `disclosure` — commercial/tool-listing disclosure only, not a runtime safety note.
  - Generic boilerplate here (e.g. "uses OAuth, handle tokens carefully" with no specifics
    about *which* tools/scopes actually write) is a common non-blocking review nit — be
    concrete about what the specific resource does.
- **No community ZIP/MCPB hosting requests.** Don't ask HeyClaude to host an uploaded
  archive at `/downloads/...`; link source, an install command, or copyable content
  instead. Maintainer-built download artifacts (with checksums/package-trust metadata) are
  a separate, post-review, maintainer-only path. Never mark `packageVerified: true` for a
  community package — only maintainers set that after verifying the artifact and source.
- **Collections must curate existing, already-reviewed entries** — not bundle brand-new,
  unreviewed resources as if they were companions.
- **Category fit:** if the closest category template doesn't actually fit, reroute before
  submitting rather than forcing it in (per `SUBMISSION_EXAMPLES.md`'s Quick Checks).
- **Don't chase reviews.** Pinging, @-mentioning, or commenting to ask about status
  *deprioritizes* the submission (CONTRIBUTING.md: expect at least 5 days added to the
  manual-queue position) and repeated pestering is itself a conduct violation.
- **Placements, jobs and claims** have dedicated website forms. Paid integrations
  use the same content PR path as free integrations.

---

## 7. What this repo does NOT accept (from AGENTS.md / CONTRIBUTING.md)

- Hand-edited generated artifacts outside explicit maintainer/internal generation work.
- Production mock/fallback data or UI claims not backed by the live API (implicit house
  standard mirrored from the sibling repos; keep entries and platform claims accurate to
  what's actually live).
- Public issue-based content intake — it's retired; use the PR-first flow.
- `pull_request_target` workflows that check out or execute fork code, or that run
  untrusted submitted code in privileged workflows.
- Auto-merge by any automation, including gittensory-orb, for either contribution type.
- Overclaiming Gittensor rewards — state only that the repo is listed on Gittensor and that
  eligibility/rewards follow Gittensor's current rules.
- Multi-account issue/PR farming — permanently blocked across all JSONbored repos on
  confirmation, per `CODE_OF_CONDUCT.md`.

When in doubt: identify which of the two contribution types you're doing first (Step 0 in
`SKILL.md`), keep the PR narrow to that type's actual scope, and validate with the command
list that matches what you changed.
