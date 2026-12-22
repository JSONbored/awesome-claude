# Content Examples

These example files show the expected frontmatter/body shape for each category.

- `SUBMISSION_EXAMPLES.md`
- `agent.example.mdx`
- `rule.example.mdx`
- `mcp.example.mdx`
- `skill.example.mdx`
- `hook.example.mdx`
- `command.example.mdx`
- `statusline.example.mdx`
- `collection.example.mdx`
- `guide.example.mdx`

Validation commands:

```bash
pnpm validate:content
pnpm validate:issue-templates
pnpm audit:content
pnpm build
```

Important:

- Use the public Submit page or a single-entry pull request for free and paid resources.
- Use `SUBMISSION_EXAMPLES.md` to compare accepted, rejected, and rerouted submissions before opening an issue or PR.
- Pull requests are welcome for advanced contributors, but generated PRs and direct PRs are still maintainer-reviewed before merge.
- Tools, apps, services, sponsored placements, claims, and jobs use the website lead forms rather than content issue templates.
- Contributor-provided affiliate, referral, or tracking URLs are rejected. Use official source, docs, release, or website URLs.
- Do not request HeyClaude-hosted ZIP/MCPB downloads for community-submitted artifacts.
- Do not add `viewCount`, `copyCount`, or `popularityScore` to content files.
- Upvotes are owned by D1 and not user-submitted content metadata.
- Skill entries should include capability metadata (`skillType`, `skillLevel`, `verificationStatus`, `verifiedAt`, `retrievalSources`). List in `testedPlatforms` only the apps you ran the skill in, or leave it out.
