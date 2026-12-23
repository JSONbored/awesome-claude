# Content Schema Reference

Canonical validator logic lives in [`packages/registry`](../../packages/registry).

## Global required fields

Every entry should include:

- `title`
- `slug`
- `description`
- `cardDescription`

## Category-specific recommended fields

- `agents`: `usageSnippet`, `copySnippet`
- `collections`: `items`
- `commands`: `commandSyntax`, `usageSnippet`, `copySnippet`
- `guides`: `usageSnippet`
- `hooks`: `trigger`, `usageSnippet`, `copySnippet`, `configSnippet`, `scriptBody`
- `mcp`: `installCommand`, `usageSnippet`, `copySnippet`, `configSnippet`. When the server does not work in all apps that can load its config, `supportedPlatforms` names those that it supports, such as `Claude Code` and `Codex`
- `plugins`: `installCommand`, `usageSnippet`, `repoUrl`, `safetyNotes`, `privacyNotes`
- `rules`: `copySnippet`
- `skills`: `installCommand`, `usageSnippet`, `copySnippet`, `skillType`, `skillLevel`, `verificationStatus`, `verifiedAt`, `retrievalSources`
- `statuslines`: `scriptLanguage`, `usageSnippet`, `copySnippet`, `configSnippet`, `scriptBody`
- `tools`: `pricingModel`, `websiteUrl`, `disclosure`

## Forbidden fields

Do not include these in content files:

- `viewCount`
- `copyCount`
- `popularityScore`

Upvotes are now owned by D1 (`votes_entries`) and not contributor metadata.

## Downloadable package policy

- Local package URLs (`/downloads/...`) must include `packageVerified: true`.
- Community submissions should provide source/docs/release URLs, install commands, retrieval sources, or full copyable content.
- Community ZIP/MCPB artifacts are not published as HeyClaude-hosted downloads.
- Skills local packages must be `.zip` under `/downloads/skills/...`.
- MCP local packages must be `.mcpb` under `/downloads/mcp/...`.

## How a skill installs

Every skill needs one command that puts it where an agent loads it, unless the entry says `installable: false`:

- **The skill lives in its own repository.** Set `installCommand` to the command that installs it, such as `npx skills add owner/repo --skill name` or `/plugin install name --marketplace owner/repo`.
- **The page is the skill.** Put its full instructions on the page, set `installCommand` to `npx skills add https://heyclau.de/entry/skills/<slug>`, and leave out `downloadUrl`. The site makes the `SKILL.md` which that command installs from the page.

Set `installable: true` for both. Libraries the skill uses belong in `prerequisites`: a command that only installs a library, or downloads a repository into the current folder, is refused.

## Skills capability metadata

Skills support two operating modes:

- `skillType: general`
- `skillType: capability-pack`

Capability packs are deep, version-aware skills and must include:

- `skillLevel: expert`
- `verificationStatus` (`validated` or `production`)
- `verifiedAt` (ISO date `YYYY-MM-DD`)
- `retrievalSources` (array of official docs/reference URLs)
- `testedPlatforms` (optional array: only the apps you ran it in, such as Claude Code)
- Required sections in markdown body:
  - `## Knowledge Freshness`
  - `## Retrieval Sources`
  - `## Core Workflow`
  - `## Capability Scope`
  - `## Production Rules`

## Validation workflow

Run before merging content changes:

```bash
pnpm validate:content
pnpm validate:clean
pnpm audit:content
pnpm build
```

## Submission workflow

- Use `/submit` first for free Claude resources. The public preflight checks:
  - Category fields
  - Required copyable assets
  - Slug shape
  - Local package requests
  - Affiliate/referral URLs
- Use direct pull requests when you are comfortable adding MDX directly and running the full gate.
- Fully valid, source-backed, non-artifact PRs may trigger the gate to open a maintainer-owned import PR after passing checks. Maintainers still review before merge.
- Tool/app/service promotions, listing claims, and jobs use the D1-backed website lead forms, not free content submissions.

For vote-state sync checks:

```bash
node scripts/sync-votes-to-d1.mjs --mode=both
node scripts/verify-d1-votes.mjs --mode=both
```
