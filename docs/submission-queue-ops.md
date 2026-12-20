# Reviewing a directory submission

Use the [listing criteria](../README.md#how-we-choose-listings) for every submission, including resubmissions. The website and direct GitHub PRs follow the same rules. Maintainers decide. Automated checks provide evidence only.

## Before acting

1. **Read the thread.** Check the current head SHA, full diff, prior reviews, author replies and revisions. Identify which requests still apply. Leave drafts to the author. Do not repeat a settled request or contradict an earlier decision without explaining what changed.
2. **Audit the exact revision.** Before approving CI or merging, inspect every changed file and embedded command. Do not run contributor code on the host. A push requires a new audit. Never edit or push to a contributor’s branch.
3. **Check scope and provenance.** Expect one source entry under `content/<category>/`. Verify attribution, category, canonical links and the install path. Check for duplicates in the directory and open PRs. Request removal of generated artifacts, hosted archives, tracking links and unsupported verification claims. Handle platform changes separately.
4. **Check the maintainer and the substance.** Identify the person or company behind the tool: a GitHub account with history, a company site with contact details, or a registry publisher that matches the source. A new account or project is fine when the work is shown; an anonymous one with nothing to check is a question to ask. Then ask what a reader gets that an existing listing or the tool's own docs do not. Search the directory for the same tool, the same upstream API and the same author's other submissions.
5. **Verify the workflow.** Identify the operator and what a user can accomplish. Compare the source, docs, package or release with the title, card, SEO copy and instructions. Look for a working example, sample output or redacted transcript. A landing page or green checks alone cannot prove that a tool works. New projects can demonstrate value without a track record.
6. **Check disclosures.** Identify paid access, credit consumption, permissions, credential handling, data destinations, retention, background activity and external writes. For financial tools, distinguish reads, unsigned transaction construction, signing, broadcasts, custody and spending authority. Request precise safety and privacy notes where they matter.
7. **Check the destination and an actual result.** Look for affiliate links, referral codes, cashback or rewards for sign-ups or purchases. Check the linked documentation and a sample result even when the submitted URL is clean. Ask for a redacted example if the evidence is unclear. Apply this check to existing entries and sponsored placements too.

## Choose a response

| Finding                                                                                                               | Action                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence is incomplete or conflicting                                                                                 | Ask for clarification on the open PR. Name the missing evidence, such as a redacted input and result.                                 |
| The maintainer cannot be identified or reached                                                                        | Ask who operates the tool and where to reach them. Close as unverifiable if the request goes unanswered.                              |
| The entry is a thin wrapper, a renamed copy or a near-duplicate of a listing                                          | Decline and name the existing listing or upstream. Invite a resubmission that shows what is different.                                |
| A listing was removed because its source, maintainer account or endpoint disappeared, and the author asks to return   | Ask for a new PR after all three have been reachable for 30 days, with a note on what happened. Verify each one again.                |
| A useful entry has a correctable defect                                                                               | Request changes. List the exact fields, failed checks or claims to correct and what would satisfy the request.                        |
| A direct link would fix the listing and the workflow itself is clean                                                  | Ask for the direct link. Ordinary service fees and unrelated partner programs alone do not disqualify a useful tool.                  |
| The advertised workflow distributes affiliate links or referral codes, or offers cashback for purchases               | Decline, even if disclosed or sponsored. Invite a version without referrals. A keyword flag alone is insufficient.                    |
| Evidence establishes spam, an incentive funnel, a duplicate, an unsafe or deceptive submission, or no usable workflow | Decline and close. Cite the specific evidence. Explain when resubmission makes sense.                                                 |
| A claim remains unverifiable after clarification                                                                      | Explain what is still unproven and close. Invite new evidence if appropriate.                                                         |
| A job, placement or claim was submitted                                                                               | Point to the relevant website form. Never suggest payment to cure an editorial rejection.                                             |
| Workflow verified, disclosures accurate, requests resolved and required checks green                                  | Leave a reasoned approval. Clear any superseded change request and manually merge only the reviewed SHA. Verify the published result. |

**Before posting**, cite one concrete observation and the criterion it supports. If you cannot justify a decline with evidence, ask a focused question. Keep comments polite, specific and public-safe. Explain any reversal. Leave a comment on every decision. Never publish private information or ask for credentials, a purchase or a live financial transaction.

## Unanswered requests

Close only after seven full days without an author reply or push following an outstanding change request. Use the first unanswered request that still applies. A reply or push needs re-review. A withdrawn or superseded request cannot start the clock. Check the current head and discussion again before closing, name the remaining fixes and invite a new PR once resolved.
