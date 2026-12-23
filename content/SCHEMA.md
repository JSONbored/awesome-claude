# Content Schema

HeyClaude content is file-backed MDX under `content/<category>/`.

The canonical registry implementation lives in `packages/registry`. Content files remain the editorial source of truth, while the registry package owns category definitions, validation helpers, derived fields, copy text, submission parsing, and public artifact builders.

## Shared fields

Every entry should include:

- `title`
- `slug`
- `category`
- `description`
- `cardDescription`
- `author`
- `dateAdded`
- `tags`
- `seoTitle`
- `seoDescription`

Important:

- `description` is a concise summary, not a feature dump. Keep it short and truthful.
- `repoUrl` is optional. Use it when there is a real upstream repository.
- Do not use the directory repo as a placeholder `repoUrl` for unrelated assets.

## Brand fields

Use these when a resource has a clear provider, product, or service brand:

- `brandName`
- `brandDomain`
- `brandAssetSource`
- `brandIconUrl`
- `brandLogoUrl`
- `brandVerifiedAt`
- `brandColors`

Important:

- `brandDomain` is the canonical enrichment key. Use the provider domain such as `asana.com`, not GitHub, docs hosting, package registry, or redirect domains.
- `brandAssetSource` should be `brandfetch` for Brandfetch CDN assets, `manual` for reviewed local/manual assets, or omitted when no brand asset is known.
- `brandIconUrl` and `brandLogoUrl` must be HTTPS Brandfetch URLs, HeyClaude/local asset URLs, or omitted. Do not hotlink arbitrary favicons.
- Brand fields are optional for submissions. Maintainers can add or correct them during review.

## Shared install/usage fields

Use these when applicable:

- `installable`
- `installCommand`
- `usageSnippet`
- `copySnippet`
- `scriptLanguage`
- `trigger`
- `prerequisites`
- `safetyNotes`
- `privacyNotes`

Use the three note-style fields for different jobs:

- `prerequisites`: setup requirements a user should complete first, such as installed runtimes, accounts, environment variables, or Claude client support.
- `safetyNotes`: execution, permission, destructive-action, background-worker, network-access, package/install, account-write, or automation risks.
- `privacyNotes`: local files, logs, credentials, telemetry, third-party data handling, retained data, or user data exposure.

`safetyNotes` and `privacyNotes` are optional arrays of short strings. They are expected when a hook, MCP server, skill, command, or statusline handles sensitive behavior. Do not use `disclosure` for these warnings; `disclosure` is reserved for tool/commercial listing status.

## Category notes

- `mcp`: prefer `installCommand`, `usageSnippet`. `installCommand` puts the server into Claude Code, as `claude mcp add` does, or installs what `configSnippet` starts. Where it only starts the server, as in `npx -y some-mcp`, the page has `claude mcp add` with the server of `configSnippet` instead. `supportedPlatforms` names the apps that the server supports, such as `Claude Code` and `Codex`, when it does not work in all that can load its config. The page then has no setup for the others. A server that only lets the Claude app sign in has `Claude Desktop` alone there
- `tools`: use `websiteUrl`, `pricingModel`, and `disclosure`; products and services should go through `/tools/submit`
- `skills`: prefer source-backed `installCommand`, `usageSnippet`, `copySnippet`, `retrievalSources`, and capability metadata
- `plugins`: use `installCommand` with the plugin and its marketplace (`claude plugin install name --marketplace owner/repo`), and `usageSnippet` for the first thing to try. `safetyNotes` name the hooks and what they do, `privacyNotes` name telemetry and how to turn it off
- `hooks`: prefer `trigger`, `usageSnippet`, `copySnippet`
- `statuslines`: prefer `scriptLanguage`, `copySnippet`
- `commands`: prefer `usageSnippet`, `copySnippet`
- `agents` and `rules`: prefer `copySnippet`
- `guides`: avoid treating guides as copy-first assets; prioritize structured walkthrough content
- `collections`: prefer `items`, `installationOrder`, and bundle guidance over `copySnippet`

## Submission paths

- Free Claude resources should start with `/submit` or a focused single-entry PR.
- The submit form runs public preflight, then opens a PR through the private submission gate.
- Fully valid, source-backed, non-artifact PRs may be merged directly by the private maintainer gate after content validation, Superagent, and private review pass.
- Tools, apps, services, sponsorships, claims, and jobs use the website lead forms, not content submissions.
- Contributor links must be official source/docs/release URLs. Affiliate, referral, tracking, or local package-hosting requests are rejected.
- Community ZIP/MCPB artifacts are not published as HeyClaude-hosted downloads. Maintainer-built packages require package trust metadata.
- Risk-bearing submissions may be blocked or sent back when execution, permission, credential, local-data, background-worker, external-write, or package behavior is not disclosed with `safetyNotes` / `privacyNotes`.

## Workflow

1. Run `pnpm validate:content:strict`
2. Run `pnpm validate:packages`
3. Run `pnpm scan:packages`
4. Run `pnpm audit:content`
5. Run `pnpm validate:clean`
6. Run `pnpm --filter web run prebuild` to regenerate registry artifacts
7. Run `pnpm test:registry-artifacts`
8. Fix missing fields and semantic audit issues
9. Regenerate README/OpenAPI when category/content counts change
