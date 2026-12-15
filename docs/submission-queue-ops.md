# Reviewing a directory submission

Use the [listing criteria](../README.md#how-we-choose-listings) for every submission, including resubmissions. The website and direct GitHub PRs follow the same rules. Maintainers decide. Automated checks provide evidence only.

## Before acting

1. **Read the thread.** Check the current head SHA, full diff, prior reviews, author replies and revisions. Identify which requests still apply. Leave drafts to the author. Do not repeat a settled request or contradict an earlier decision without explaining what changed.
2. **Audit the exact revision.** Before approving CI or merging, inspect every changed file and embedded command. Do not run contributor code on the host. A push requires a new audit. Never edit or push to a contributor’s branch.
3. **Check scope and provenance.** Expect one source entry under `content/<category>/`. Verify attribution, category, canonical links and the install path. Check for duplicates in the directory and open PRs. Request removal of generated artifacts, hosted archives, tracking links and unsupported verification claims. Handle platform changes separately.
4. **Verify the workflow.** Identify the operator and what a user can accomplish. Compare the source, docs, package or release with the title, card, SEO copy and instructions. Look for a working example, sample output or redacted transcript. A landing page or green checks alone cannot prove that a tool works. New projects can demonstrate value without a track record.
5. **Check disclosures.** Identify paid access, credit consumption, permissions, credential handling, data destinations, retention, background activity and external writes. For financial tools, distinguish reads, unsigned transaction construction, signing, broadcasts, custody and spending authority. Request precise safety and privacy notes where they matter.
6. **Check independence.** What task remains if the referral link, reward or sales pitch is removed? A useful integration with one tracked URL usually needs a direct link. A product built mainly to drive referrals, cashback or commissions should be declined. Paid access, crypto, trading, a young repository or a keyword flag alone never justify a decline. Sponsorship cannot change this decision.

## Choose a response

| Finding                                                                                                               | Action                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence is incomplete or conflicting                                                                                 | Ask for clarification on the open PR. Name the missing evidence, such as a redacted input and result.                                 |
| A useful entry has a correctable defect                                                                               | Request changes. List the exact fields, failed checks or claims to correct and what would satisfy the request.                        |
| Evidence establishes spam, an incentive funnel, a duplicate, an unsafe or deceptive submission, or no usable workflow | Decline and close. Cite the specific evidence. Explain when resubmission makes sense.                                                 |
| A claim remains unverifiable after clarification                                                                      | Explain what is still unproven and close. Invite new evidence if appropriate.                                                         |
| A job, placement or claim was submitted                                                                               | Point to the relevant website form. Never suggest payment to cure an editorial rejection.                                             |
| Workflow verified, disclosures accurate, requests resolved and required checks green                                  | Leave a reasoned approval. Clear any superseded change request and manually merge only the reviewed SHA. Verify the published result. |

**Before posting**, cite one concrete observation and the criterion it supports. If you cannot justify a decline with evidence, ask a focused question. Keep comments polite, specific and public-safe. Explain any reversal. Leave a comment on every decision. Never publish private information or ask for credentials, a purchase or a live financial transaction.

## Unanswered requests

Close only after seven full days without an author reply or push following an outstanding change request. Use the first unanswered request that still applies. A reply or push needs re-review. A withdrawn or superseded request cannot start the clock. Check the current head and discussion again before closing, name the remaining fixes and invite a new PR once resolved.
