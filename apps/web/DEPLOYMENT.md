# Web Deployment Notes (TanStack Start on Cloudflare)

## Runtime model

- This project deploys as a TanStack Start app bundled by Vite/Nitro for
  Cloudflare Workers.
- Production worker: `heyclaude-prod` (the only one; there is no dev Worker)
- File routes under `apps/web/src/routes/**` include both page routes and
  server-side API handlers that run inside each Worker.

## Workers Free budget

`heyclaude-prod` runs on the Workers Free plan: 10 ms of CPU per request and per
Cron Trigger (an invocation over it is answered `503`/error 1102), 100,000
Worker requests a day, 5 Cron Triggers per account, 1 s of startup work.
Static asset requests are free and never invoke the Worker. So:

- **Build content is static.** `scripts/prerender-static.mjs` (the
  `web prerender` jobs in `.github/workflows/web-deploy.yml`) renders every
  sitemap page, the feeds and `llms*.txt`, the `.well-known` documents, the
  registry API answers that take no query (`/api/registry/manifest`,
  `/categories`, `/feed`, `/entries/<category>/<slug>`), every OG card and
  badge a page names, and the not-found page, and ships them as assets.
  `public/_headers` gives the extensionless ones their types.
- **Pages read live data in the browser.** `/jobs` fetches `/api/jobs`, and
  `/brief` calls its published-issues server function on mount, so both are
  prerendered too.
- **Entry pages load one build-generated context file.** The file supplies
  related cards, comparison links, and contributor attribution. Normal entry
  navigation leaves the full directory catalog out of the initial JavaScript.
- **The Worker keeps** the API routes that read a query or D1, `/api/mcp`,
  the analytics proxy, single job listings and brief issues, the trending feed,
  legacy redirects, and fallbacks for an OG card no build shipped. Each must fit
  10 ms: no registry-wide work per request (lazy data, `lib/lazy-value.ts`;
  per-isolate caches) and no module evaluation in the first request (the SSR
  modules load at startup, `plugins/warm-ssr.ts`).
- **Registry-wide scheduled jobs run in GitHub Actions**
  (`.github/workflows/scheduled-*.yml`): source-repo signals, the IndexNow push
  and the Weekly Brief draft. They reach D1 over its REST API, which needs the
  repository's `CLOUDFLARE_API_TOKEN` to carry Account › D1 › Edit. The Worker's
  crons only send the brief preview and approved issues, and every ten minutes
  check the public services for `/status` (`plugins/status-probe-scheduled.ts`).

To measure a route's CPU, run the built Worker locally
(`pnpm exec wrangler dev --config dist/server/wrangler.json --local`) and take a
V8 CPU profile around the request through the inspector on port 9229
(DevTools' Profiler domain); the samples that are not `(idle)` are the
request's CPU. A local profile undercounts production, so aim well under 10 ms.

## Required bindings

Configured in [`wrangler.jsonc`](./wrangler.jsonc):

- `SITE_DB` (D1) for durable upvotes, reviewed jobs listings, listing leads, commercial placements, community signals, source repository signals, and future dynamic site state.
- Production uses the existing `heyclaude-votes` database for continuity.
- `API_REGISTRY_RATE_LIMIT`, `API_DYNAMIC_RATE_LIMIT`,
  `API_STRICT_RATE_LIMIT`, and `API_MCP_RATE_LIMIT` for Cloudflare-native
  per-route rate limiting. The MCP binding is intentionally separate so the
  public no-key MCP endpoint keeps a durable `60 requests/minute/IP` production
  cap. The app also keeps an in-process development fallback, but production
  should rely on the Worker bindings configured in `wrangler.jsonc`.

## D1 setup

1. Create database:

```bash
pnpm --filter web exec wrangler d1 create heyclaude-site-state
```

2. Set `database_name` and `database_id` returned by Cloudflare in [`wrangler.jsonc`](./wrangler.jsonc) for `SITE_DB`.

Production currently points at the historical `heyclaude-votes` database name
for continuity. The binding is the source of truth; new environments should use
a site-state name because the same D1 database now stores votes, jobs, leads,
placements, intents, community signals, and source repository signals.

3. Apply migrations:

```bash
pnpm --filter web db:migrate:remote
```

Without a local Cloudflare login, dispatch the `site-db-migrations` workflow
from `main`. It lists the pending migrations; run it again with `apply` set to
those file names to apply them.

Local migration:

```bash
pnpm --filter web db:migrate:local
```

Current migrations include:

- `0001_votes.sql` for upvotes
- `0002_jobs.sql` for reviewed jobs listing records
- `0003_commercial_leads.sql` for job/tool listing leads and commercial placement windows
- `0004_intent_events.sql` for privacy-light copy/open/install/download/vote intent counters
- `0005_community_signals.sql` for used-this, works-for-me, and reported-broken listing signals
- `0006_jobs_curation_and_claims.sql` for curated job source fields, claim leads, and stale job review states
- `0007_jobs_admin_indexes.sql` for reviewed job admin queues, expiry checks, and paid placement windows
- `0008_jobs_compensation_metadata.sql` for dedicated salary, equity, bonus, and benefits/perks job metadata
- `0009_source_repo_signals.sql` for cached source repository stars, forks, upstream update timestamps, and refresh errors
- `0010_brief_issues.sql` for persisted Weekly Brief issues (draft/approved/sent status, JSON payload, scheduled send time)
- `0011_sponsor_creative.sql` for a sponsor's campaign reference, approved copy, and destination
- `0012_brief_delivery_receipts.sql` for private Weekly Brief provider receipts
- `0013_listing_lead_delivery_receipts.sql` for private commercial email and Discord receipts
- `0014_brief_preview_receipts.sql` for private Weekly Brief preview receipts
- `0015_mcp_sponsor_booking_windows.sql` for valid, non-overlapping paid MCP sponsorship windows
- `0016_commercial_receipt_identity.sql` for one placement per settlement receipt
- `0017_sponsor_bookings.sql` for sponsor bookings in any category: linked entries, an optional logo, and up to four sponsors at once (replaces the `0015` window check)
- `0018_mcp_usage_daily.sql` for daily counts of hosted MCP calls by method, tool and client family (counts only, no caller data)
- `0019_status_checks.sql` for the status page: daily check and failure counts per service and one row per outage, written by the status probe
- `0020_ai_visits_daily.sql` for daily counts of visits from AI tools by tool, purpose and site section (counts only, no caller data)
- `0021_analytics_buffer.sql` for encrypted analytics deliveries pending retry
- `0022_listing_inbox.sql`
- `0023_source_repo_license.sql` for the license GitHub reports for each cached source repository
- `0024_source_repo_activity.sql` for each cached source repository's last push, and whether its owner has archived it
- `0025_server_checks.sql` for what each listed MCP server answered in the weekly check: its tools, or a request to sign in

The jobs board renders active reviewed D1 rows only. Curated, employer-submitted,
claimed, featured, and sponsored jobs all go through the same private D1-backed
review path. Closed, stale-review, archived, or expired roles are excluded from
the public jobs index, sitemap, and JobPosting data. Compensation metadata is
split into salary, equity, bonus, and benefits/perks fields so salary ranges can
feed `JobPosting.baseSalary` truthfully without mixing in equity or bonus copy.
Public job intake stays shallow and lead-first. The strict content-quality gate
only applies when private reviewed rows are activated as paid `standard`,
`featured`, or `sponsored` listings.

Before a release, validate the jobs schema against local and production D1. Remote checks require a Cloudflare API token with D1 read access:

```bash
pnpm --filter web db:migrate:local
pnpm validate:d1-jobs -- --local
CLOUDFLARE_API_TOKEN=... pnpm validate:d1-jobs -- --remote
```

Manage reviewed jobs through the token-protected admin API. The
[jobs operations runbook](../../docs/jobs-revenue-ops.md#operator-commands)
lists the production commands. For a local rehearsal, set a disposable
`ADMIN_API_TOKEN` in the ignored `apps/web/.dev.vars` file and export the same
value in the terminal running the CLI. Apply the local migrations before
starting the Worker preview.

```bash
pnpm --filter web db:migrate:local
pnpm --filter web preview
```

Run the read-only commands in a second terminal using the loopback URL printed
by Wrangler. The examples use its default port.

```bash
pnpm jobs:admin health --base-url http://127.0.0.1:8787
pnpm jobs:check-sources -- --base-url http://127.0.0.1:8787 --dry-run
```

The source checker reads active and stale-review jobs. Healthy source pages are
revalidated, first failed checks move to `stale_pending_review`, and repeated
failures are closed. Healthy stale-review jobs reactivate only when the live
source check and public exposure gate both pass. Shallow active rows, source
mismatches, closed source pages, or missing apply signals are kept out of public
jobs, sitemap coverage, and `JobPosting` JSON-LD. See
`docs/jobs-revenue-ops.md` for the lead review, scheduled source revalidation,
enrichment, payment review, and follow-up templates.

## Build/deploy commands

The [web deployment workflow](../../.github/workflows/web-deploy.yml) builds,
prerenders, and checks affected pull requests. The same workflow deploys updates
to the production Worker from `main`.

To deploy manually, run the web deployment command.

```bash
pnpm --filter web deploy:prod
```

That command runs:

1. registry artifact generation
2. `vite build`, which emits `dist/client` and `dist/server/index.mjs`
3. `wrangler deploy --config wrangler.jsonc --env ""`

Always pass the explicit Wrangler config and environment. TanStack/Nitro emits a
redirected `dist/server/wrangler.json`; invoking `wrangler deploy` without
`--config wrangler.jsonc` can make Wrangler validate that generated redirected
config and reject it when environments are present.

For local Worker-runtime preview:

```bash
pnpm --filter web preview
```

After production is deployed and the new sitemap is live, IndexNow can be
submitted with:

```bash
INDEXNOW_SUBMIT=1 pnpm indexnow:submit
```

The public key file is committed under `apps/web/public/` and served from the
site root. See [`docs/indexnow.md`](../../docs/indexnow.md) for dry-run and CI
guard details.

For eligible same-repository pull requests, CI checks the artifact contract and
MCP endpoint when Cloudflare publishes a preview URL. To check a preview manually,
pass its base URL to the artifact validator.

```bash
pnpm validate:deployment-artifacts -- --base-url https://<preview-host>
```

The workflow skips hosted preview checks when a preview URL is unavailable.
The build and release-page checks still run for affected pull requests.

## Newsletter (Resend)

Set secrets/vars in Cloudflare:

```bash
pnpm --filter web exec wrangler secret put RESEND_API_KEY
pnpm --filter web exec wrangler secret put RESEND_SEGMENT_ID
pnpm --filter web exec wrangler secret put RESEND_WEBHOOK_SECRET
pnpm --filter web exec wrangler secret put DISCORD_WEBHOOK_URL
```

Hosted MCP analytics go to the PostHog project named by `POSTHOG_PROJECT_TOKEN` in `wrangler.jsonc`
(`lib/mcp-posthog-lib.ts`). The token is a write-only public key, so it is a plain setting. Add
`POSTHOG_HOST` there (`https://eu.i.posthog.com`) for an EU project.

Public vars (non-secret), set in Cloudflare dashboard for each worker environment:

These names are preserved for deployment compatibility even though the app is no
longer a Next.js app.

- `NEXT_PUBLIC_DISCORD_URL`
- `NEXT_PUBLIC_TWITTER_URL`
- `VITE_SUBMISSION_GATE_URL` or `NEXT_PUBLIC_SUBMISSION_GATE_URL`: unset. No
  submission-gate Worker is deployed, so `/submit` hands the contributor a
  single-entry PR draft.
- `VITE_UMAMI_WEBSITE_ID` and `UMAMI_WEBSITE_ID` set to the Umami website ID.
- `VITE_UMAMI_ALLOWED_HOSTS` set to production hostnames that should emit
  browser analytics, for example `heyclau.de,www.heyclau.de`.
- `UMAMI_UPSTREAM_URL` set to the Umami instance origin and
  `UMAMI_ALLOWED_UPSTREAM_ORIGINS` set to the allowed upstream origin. Browser
  analytics is emitted by bundled first-party code and collector posts are
  proxied through `/u/api/send`; the site does not proxy or execute the upstream
  Umami tracker script as same-origin JavaScript.

The public website only runs submission preflight; it writes no content.

Required secrets, per environment:

```bash
pnpm --filter web exec wrangler secret put ADMIN_API_TOKEN
```

For local development, copy `.dev.vars.example` to `.dev.vars` and fill values.

Newsletter emails (confirm, welcome, weekly digest) are generated in-worker from
`apps/web/src/lib/newsletter-emails.ts` — a single design-system token source, no
React Email or template-sync step. Sending is automated: the confirm email on
signup (`api/newsletter/subscribe`), the welcome email on confirm
(`api/public/newsletter/confirm`), and unsubscribe confirmation on request
(`api/public/newsletter/unsubscribe`). The Weekly Brief's Friday draft is
generated by the `scheduled-brief-draft` GitHub Actions workflow, and the Worker's
6-hourly and Sunday crons (`plugins/newsletter-digest-scheduled.ts`) send the
maintainer preview and the approved issue. Set `RESEND_API_KEY`,
`RESEND_SEGMENT_ID`, and `NEWSLETTER_CONFIRM_SECRET`. Set `RESEND_FROM` to
override the default verified sender. Set `RESEND_WEBHOOK_SECRET` and
`DISCORD_WEBHOOK_URL` when using the subscriber webhook.

## TanStack/Nitro Cloudflare notes used in this project

- `apps/web/vite.config.ts` enables TanStack Start with Nitro output.
- `apps/web/src/server.ts` wraps requests in Cloudflare runtime context so API
  helpers can read Worker bindings without importing framework-specific globals.
- `wrangler.jsonc` points at `dist/server/index.mjs` and `dist/client`.
- Nitro also writes generated deployment metadata under `dist/`; generated
  build output must not be committed.
- Static asset cache headers are set in `public/_headers`.

## Git-integrated Cloudflare worker settings

If configuring deployments from the Cloudflare dashboard (Workers + Git):

- Build command: `pnpm --filter web deploy`
- Root directory: repository root
- Build system Node.js version: `22`
- Package manager: `pnpm`
- Production branch: `main` (for `heyclaude-prod`)
- Environment vars/secrets: configure per worker environment in Cloudflare dashboard
