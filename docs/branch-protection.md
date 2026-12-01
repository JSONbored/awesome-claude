# Branch Protection

`main` is the production promotion branch. Production deploys should remain
gated by the Cloudflare Worker and GitHub integration attached to `main`.

Required checks before merging:

- `required-pr-gate`
- `Superagent Security Scan`

`required-pr-gate` summarizes the routed `PR Validation` lanes. Only lanes
relevant to the changed files should run. Content submissions run the affected
content category validators plus `validate-content-policy`; web, MCP, Raycast,
package, registry, and CI lanes run only when their owned files change.

`Superagent Security Scan` is the installed Superagent GitHub App security
gate. It is required because it owns the current security/trust check surface.

Advisory checks before merging:

- `superagent-repo-scan`, when manually dispatched or scanner secrets are
  available for advisory runs.
- `pipelock-advisory-scan`.

Local Superagent repo scan, Pipelock, CodeRabbit, Gittensory, and other
assistant/advisory checks should stay non-required unless maintainers
deliberately promote them. Socket should apply only to dependency PRs.

There is no development Worker; `heyclaude-prod` is the only one. If Cloudflare
Git previews publish a GitHub Deployment environment URL, CI resolves and
validates that URL.
For same-repo deployable PRs, missing preview deployment credentials or a missing
resolved preview URL must fail `validate-pr-preview`.

No submission gate Worker is deployed; the website's `/submit` flow hands the
contributor a single-entry PR draft.

Do not run production deploy commands from feature branches. Production updates
must flow through the protected `main` branch.
