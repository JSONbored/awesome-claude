# Jobs Revenue Ops

HeyClaude jobs are lead-first and review-gated. The public form is intentionally
short so employers can express interest quickly. Publication remains private
D1-backed review work, and paid jobs cannot be activated until the reviewed row
passes the paid job content-quality gate. Any active job that does not clear the
public source/depth gate is kept out of the jobs index, sitemap, and
`JobPosting` JSON-LD.

## Intake Policy

- Public required fields: contact name, contact email, company, role title, and
  HTTPS apply URL.
- The message field is optional. Use it for launch timing, preferred tier,
  compensation notes, or context that is not obvious from the apply link.
- Tier selection is intent only. Do not send checkout until role fit and source
  quality are approved.
- Applications stay external. HeyClaude never hosts candidate applications.

## Lead-To-Listing Runbook

1. Review the lead from `/api/admin/listing-leads` or CSV export.
2. Open the canonical employer or ATS apply URL and verify the role is live.
3. Confirm the role fits HeyClaude: Claude, MCP, agents, AI tooling, developer
   infrastructure, automation, or adjacent AI workflow roles.
4. Enrich a private D1 job row with original HeyClaude copy:
   - 120+ character summary
   - 300+ character role detail
   - 3+ responsibilities
   - 3+ requirements
   - 2+ benefits/perks for paid listings
   - compensation, equity, and bonus when published by the employer
   - employment type, source URL, posted date, expiration, and verification date
5. For the 30-day featured listing, confirm the approved copy, placement
   window, and invoice or checkout reference. Use the existing approved payment
   path and verify settlement before activating the listing.
6. After confirming settlement, record the private commercial placement with
   target kind `job`, the job slug as its target key, the matching tier, the
   provider and stable settlement reference, and its UTC start and end. Repeat
   confirmations refer to the same placement. Activate the placement, then the
   reviewed job. Verify the paid label, expiry, and employer apply link.
   The public expiry is the earlier of the employer's closing date and the
   settled placement end. Responses containing a paid listing bypass caches
   so a withdrawal takes effect on the next request. Use the
   [apply click query](umami-ops-runbook.md#campaign-reporting) for reporting.
7. Let the scheduled source checker run daily while listings are active. Use a
   manual dry run before applying risky bulk changes.

## Operator Commands

```bash
ADMIN_API_TOKEN=... pnpm jobs:admin health --base-url https://heyclau.de
ADMIN_API_TOKEN=... pnpm jobs:admin list --base-url https://heyclau.de --status pending_review
ADMIN_API_TOKEN=... pnpm jobs:admin upsert --base-url https://heyclau.de --file job.json
ADMIN_API_TOKEN=... pnpm jobs:admin transition --base-url https://heyclau.de --slug role-slug --action activate
ADMIN_API_TOKEN=... pnpm jobs:check-sources -- --base-url https://heyclau.de --dry-run
ADMIN_API_TOKEN=... pnpm jobs:check-sources -- --base-url https://heyclau.de --apply
```

`HEYCLAUDE_ADMIN_BASE_URL` may be used instead of `--base-url`.

## Scheduled Source Revalidation

`.github/workflows/jobs-source-revalidation.yml` runs the source checker through
the Worker admin API. It does not read or write D1 directly from GitHub.

- To publish one reviewed free role from an official employer posting, dispatch
  the workflow on `main` with `curated_job` set to the public listing JSON.
  Include the employer source URL, verification date, and remote eligibility.
  Use the original slug when correcting an existing curated listing. Supply its
  full public record when updating it because an upsert replaces the listing.
- Scheduled runs default to `apply` mode against
  `JOBS_SOURCE_CHECK_BASE_URL`, or `https://heyclau.de` when that repository
  variable is unset.
- Manual `workflow_dispatch` runs without a curated job default to `dry-run`.
  The workflow reads the mode and base URL from the repository variables
  `JOBS_SOURCE_CHECK_MODE` and `JOBS_SOURCE_CHECK_BASE_URL`. For local dry runs,
  use the [Worker preview](../apps/web/DEPLOYMENT.md#d1-setup).
- `dry-run` prints planned transitions and fails when any source is unhealthy.
- `apply` writes lifecycle transitions and uses `--allow-unhealthy`, so a
  closed or shallow job becomes operator-visible in the job summary without
  failing the workflow after the transition is applied.
- The workflow writes a Markdown table to `GITHUB_STEP_SUMMARY` showing each
  slug, previous state, action, next state, source result, and reason.

Required GitHub secret:

- `JOBS_ADMIN_API_TOKEN` preferred, or `ADMIN_API_TOKEN` / `LEADS_ADMIN_TOKEN`
  if already configured.

The checker compares reviewed D1 content against live source facts. A role must
still expose title/company/apply signals, avoid closed-role copy, and meet the
public source/depth gate before an active or stale-review row remains public.

## Follow-Up Templates

### Request Missing Role Details

Subject: HeyClaude job listing details for `{role}`

Thanks for sending `{role}`. The apply link is enough to start review. Before we
publish, we need to confirm a few details so the listing is useful and accurate:

- canonical employer or ATS apply URL
- location and remote policy
- employment type
- salary or compensation range if public
- equity, bonus, benefits, or perks if public
- target launch date and preferred listing tier

Applications will stay on your employer/ATS page. HeyClaude prepares the
listing copy from verified source material and sends payment steps only after
review.

### Approved And Checkout Ready

Subject: HeyClaude listing approved for `{role}`

The role fits HeyClaude and is ready for listing prep. Next steps:

- review the prepared summary and public listing facts
- choose placement window and tier
- use the approved invoice or checkout link after confirming the listing is accurate

Invoice or checkout: `{payment_url}`

Payment does not auto-publish the role. We activate the reviewed D1 listing
after payment state and final copy are confirmed.

### Listing Published

Subject: HeyClaude listing is live for `{role}`

Your HeyClaude listing is live:

`{heyclaude_job_url}`

Candidates apply on the employer/ATS page:

`{apply_url}`

We will keep checking the source page during the placement window. Send updates
or closure notices to `{jobs_email}`.

### Renewal Reminder

Subject: HeyClaude listing renewal for `{role}`

The placement window for `{role}` is approaching renewal. If the role is still
open, reply with confirmation or send an updated apply URL/source page. If the
role has closed, we will remove it from active jobs and search-indexable
JobPosting surfaces.

### Stale Or Closed Source

Subject: Source check needed for `{role}`

Our source check could not confirm that `{role}` is still accepting
applications. Please send the current canonical apply URL or confirm the role is
closed. Until confirmed, HeyClaude may mark the listing stale or remove it from
active jobs and sitemap coverage.
