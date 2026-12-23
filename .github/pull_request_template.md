# Summary

Describe the change and who it helps. Keep the section that applies and delete the rest.

Linked issue (optional)

## Directory entry

**Maintainer and purpose** — Link the public project account, issue tracker or support channel. Finish this sentence: Somebody who … uses it to …, and without it they would have to …

**Closest existing listing** — [Search the directory](https://heyclau.de/browse), link the closest entry and say what yours does that it does not.

**One working example** — From a real run: the request, the tools it called and the actual result, or a link to a reproducible example. Redact secrets and personal data.

**Affiliation and access** — State your relationship to the project, accounts, subscriptions and usage credits. Describe permissions, writes and data sharing. For financial tools, distinguish viewing, preparing unsigned transactions, signing and spending.

- [ ] I checked the [listing criteria](https://heyclau.de/submit#editorial-policy) and used direct links to the source or official docs. The listing and example results contain no affiliate links, referral codes or cashback offers.
- [ ] I changed one `content/<category>/<slug>.mdx` file. `submittedBy` and `submittedByUrl` identify my GitHub account. No generated files, hosted downloads or usage counters are included.
- [ ] I read [the twelve checks](https://github.com/JSONbored/awesome-claude/blob/main/docs/submission-queue-ops.md#the-twelve-checks). The entry names every permission, cost and data destination, and nothing in it is hidden or addresses a reviewer or a model.
- [ ] I checked the installation and usage examples, including any skill metadata. I ran `pnpm validate:content:strict` or will rely on CI.

After publication, open **Share** on the entry to copy its link or preview a README badge.

## Quality Evidence

For platform changes, list affected routes, components or tools, expected behavior, focused checks and build results. Include package validation and scanning for artifact changes.

- Important edge cases or invariants
- Backward compatibility notes
- Accessibility notes for UI changes
- Desktop: screenshot or `No visual impact` with a reason
- Mobile: screenshot or `No visual impact` with a reason

For registry API endpoint PRs, include the handler, central contract, OpenAPI impact and contract tests.

- Origin-check and rate-limit posture
- Generator reproducibility and checks
