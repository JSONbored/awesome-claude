# Contributing to HeyClaude

HeyClaude is a curated directory for Claude agents, MCP servers, skills, plugins, commands, hooks, rules, guides, collections, statuslines, and related AI workflow resources.

## Contribution paths

### 1. Submit a resource

[Submit a resource](https://heyclau.de/submit) to check one entry and prepare a GitHub pull request for `content/<category>/<slug>.mdx` on `main`.

Directory listings are free. We welcome useful open-source projects and paid integrations, including services that require a subscription or usage credits. No free tier is required. Review the [listing criteria](README.md#how-we-choose-listings).

We are selective. Before you write an entry, finish this sentence without advertising words: "Somebody who … uses it to …, and without it they would have to …". If a plain request to Claude, a web search or an existing listing does the same, we will decline it. [The twelve checks](docs/submission-queue-ops.md#the-twelve-checks) that every submission goes through are public. Read them first and you will rarely need a second round.

- Show one task a Claude user can complete. Link the canonical source or official docs, give setup steps and include a working example from a real run: the request, the tools it called and what came back. Redact personal data, credentials and private URLs.
- Link a public maintainer profile, issue tracker or support channel. Search existing listings and open PRs, name the closest one and explain what your workflow adds. New projects can qualify with a reproducible example.
- Submit one listing for each product. We decline a series that repeats one idea for other topics, regions or brands.
- State your relationship to the project, any account or paid access requirements and which actions consume credits. Describe permissions, data sharing, writes and costs.
- For crypto, trading and financial tools, distinguish read-only queries from preparing, signing or broadcasting transactions. Identify custody, spending authority and confirmation steps where applicable.
- Use direct links. We decline affiliate links, referral codes and cashback offers in submissions and tool results, even when disclosed or sponsored. We also decline deceptive claims and sales pitches without a usable workflow.

For standalone apps, use the [tool listing form](https://heyclau.de/tools/submit). [Sponsorship](https://heyclau.de/sponsor) buys labeled placement only. It cannot change acceptance, organic ranking or trust badges. [Post a job](https://heyclau.de/jobs/post) or [update or remove a listing](https://heyclau.de/claim) separately.

No CLA signature is required. Repo checks focus on submission quality, source verification, contributor trust, and security review.

### 2. Open a direct PR

Direct PRs are the advanced path. Edit source content under `content/<category>/`, keep the PR focused on one entry, and target `main`.

Keep submissions concrete. Include canonical source URLs, docs, install/config details, and enough context for someone else to verify the entry.

> **Submit your own work, with credit to original sources.** Plagiarism — copying another contributor's PR or submission and passing it off as your own, including duplicated or lightly reworded copies filed under a different account — is a hard violation. Anyone attempting to cheat, copy from others, or farm contribution rewards is **permanently blocked from contributing across all of our repositories**. See [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

> Filing your own issue and then opening a PR that resolves it is welcome, and a PR with no linked issue is fine — neither is farming. What is against policy is **using more than one account you control (alt / sock-puppet accounts) — e.g. one account opening issues for another to "resolve" — to inflate contribution credit**, along with manufacturing low-value issues and bulk point-chasing submissions. Farmed work earns no linked-issue bonus, and repeat or any confirmed multi-account farming is closed on sight and blocked. Enforcement is proportional; the full ladder is in [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

For accepted, rejected, and rerouted examples across agents, MCP servers, skills, hooks, commands, collections, and paid/tool listings, see [`examples/content/SUBMISSION_EXAMPLES.md`](examples/content/SUBMISSION_EXAMPLES.md).

For hooks, MCP servers, skills, commands, and statuslines, disclose meaningful safety/privacy behavior in the submission fields:

- `safety_notes`: code execution, package install risk, write/delete actions, background workers, network access, account writes, or destructive behavior.
- `privacy_notes`: local file access, logs, credentials, telemetry, third-party API calls, retained data, or user data exposure.

Use `prerequisites` only for setup requirements. Use `disclosure` only for commercial/tool listing status.

External contributor PRs should not include generated files.

Do not edit these in external content PRs:

- `README.md`
- `apps/web/public/data/**`
- `apps/web/src/generated/**`
- `apps/web/src/routeTree.gen.ts`
- `apps/web/public/downloads/**`

Maintainer automation regenerates those outputs.

For frontend, page, product, API, MCP, Raycast, or other feature work, include enough review evidence for maintainers to understand the behavior without guessing:

- Frontend/page/UI changes: attach desktop and mobile screenshots in the PR, or clearly write `No visual impact` when the change is non-visual.
- New features: list changed routes, pages, components, commands, tools, or endpoints, plus the expected behavior and important edge cases.
- Backend/API/MCP/Raycast changes: list the invariants that must remain true, validation commands, and any backward-compatibility notes.
- Accessibility-sensitive UI changes: mention keyboard, focus, label, and mobile behavior where relevant.
- Content-only changes that do not alter rendering may skip screenshots, but should say so explicitly.

Screenshots are manual-review evidence, not a separate CI gate. Maintainers may request changes when UI or feature PRs omit screenshots, invariants, or meaningful validation.

## Development environment

Use the local environment you prefer, or open the repo in the included minimal devcontainer/Codespaces setup. The devcontainer standardizes Node and pnpm but intentionally avoids heavy browser installs by default.

Run Corepack from the repository root so it uses the pnpm version pinned in
`package.json`.

```sh
corepack enable
pnpm install --frozen-lockfile
```

Normal PR validation does not require Playwright. For user-facing page changes,
include desktop and mobile screenshots or a clear `No visual impact` note in the
PR, then run the focused checks listed below.

For one-entry PRs, open **Checks** on GitHub. Start with `validate-submission-source` for field and policy errors, `validate-worktree` for formatting and `validate-registry` for generated output. Push fixes to the same branch. A maintainer reviews the workflow and evidence even when all checks pass.

## Package and artifact policy

Community submissions should be source-backed, not artifact-hosting requests.

- Do not ask HeyClaude to host a community-submitted ZIP/MCPB at `/downloads/...`.
- For skills, give the command that installs the skill itself. A skill whose full instructions are on its page installs from that page. See [How a skill installs](examples/content/SCHEMA.md#how-a-skill-installs).
- Maintainer-built package downloads are convenience artifacts created after review.
- Package validation/scanning is defense in depth, not a guarantee that anything is safe to run.

If you are submitting a package-like resource, include the source repository and explain how the package was built. Maintainers may use quarantined review and scanner tooling before deciding whether to publish any rebuilt package.

## Local validation

For a direct content PR, keep validation narrow:

```sh
pnpm install --frozen-lockfile
pnpm validate:content:strict
```

Do not run generation or commit build output for one-file content submissions.
The website, API, Raycast, LLM, MCP, and route artifacts are generated during
CI/build/deploy from the accepted source content.

Every pull request, content submissions included, also runs `trunk check` on the
lines it changes (markdownlint, prettier, yamllint, osv-scanner and the other
linters in `.trunk/trunk.yaml`). If it fails, [install Trunk](https://docs.trunk.io/code-quality/setup-and-installation) and fix the
findings on your branch:

```sh
trunk fmt    # applies the formatting fixes
trunk check  # lists what is left to fix by hand
```

For platform, package, API, MCP, Raycast, or maintainer artifact work, run the
focused checks that match the changed surface:

```sh
pnpm install --frozen-lockfile
pnpm validate:packages
pnpm scan:packages
pnpm test:submission-pr-first
pnpm test:registry-artifacts
pnpm validate:raycast-feed
pnpm build
```

For HTTP MCP validation, start `pnpm --filter web preview` in another terminal.
Use the port printed by Wrangler if it differs from the default.

```sh
MCP_ENDPOINT_URL=http://127.0.0.1:8787/api/mcp pnpm --filter @heyclaude/mcp validate:endpoint
```

If you changed categories or submission fields, also run:

```sh
pnpm generate:readme
pnpm generate:openapi
```

Direct contributors should usually leave generated output out of the PR unless a maintainer asks for it.

## Gittensor-listed repository

HeyClaude is listed on Gittensor as an incentivized repository. Contribution eligibility, scoring, and rewards are governed by Gittensor's current rules, not by this repository.

Please do not spam issues or PRs for scoring. High-quality contributions are easier to review, more likely to merge, and better for the directory.

## Review expectations

Maintainers may ask for:

- canonical source or docs
- clearer install/use instructions
- category changes
- removal of generated files
- security or provenance clarification
- safety/privacy notes for sensitive behavior
- source-only resubmission instead of uploaded artifacts

Maintainers review every submission. We ask for clarification when evidence is unclear, especially for new projects. If something is fixable, we request specific changes on the same PR. Reply there or push your update. We may close a PR after seven full days without an author reply or push following a change request, or when the same gap is still open after two rounds. You can open a new one once it is settled.

We explain decisions on the PR. If we misunderstood a submission, please point us to the relevant evidence there. Review time varies with the queue.

**Don't chase reviews.** Check your PR for validation results and feedback. Do **not** DM, @-mention, or comment asking for a review or status — it will not speed anything up and **will deprioritize your submission (expect at least 5 days added to its place in the manual queue)**. Persistent pestering (here, Discord, or elsewhere) is a conduct violation and may get the submission closed and the account blocked.

## Conduct

Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
