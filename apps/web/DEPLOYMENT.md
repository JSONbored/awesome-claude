# Web Deployment Notes (TanStack Start on Cloudflare)

## Runtime model

- This project deploys as a TanStack Start app bundled by Vite/Nitro for
  Cloudflare Workers.
- Production worker: `heyclaude-prod`
- Development worker: `heyclaude-dev`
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
  two crons only send the brief preview and approved issues.

To measure a route's CPU, run the built Worker locally
(`pnpm exec wrangler dev --config dist/server/wrangler.json --local`) and take a
V8 CPU profile around the request through the inspector on port 9229
(DevTools' Profiler domain); the samples that are not `(idle)` are the
request's CPU. A local profile undercounts production, so aim well under 10 ms.

## Required bindings

Configured in [`wrangler.jsonc`](./wrangler.jsonc):

- `SITE_DB` (D1) for durable upvotes, reviewed jobs listings, listing leads, commercial placements, community signals, source repository signals, and future dynamic site state.
- Production uses the existing `heyclaude-votes` database for continuity.
- Development uses the separate `heyclaude-dev-site-state` database so PR/dev
  testing does not mutate production votes, jobs, leads, or community signals.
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
pnpm --filter web exec wrangler d1 migrations apply SITE_DB --remote --env dev
```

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

The jobs board renders active reviewed D1 rows only. Curated, employer-submitted,
claimed, featured, and sponsored jobs all go through the same private D1-backed
review path. Closed, stale-review, archived, or expired roles are excluded from
the public jobs index, sitemap, and JobPosting data. Compensation metadata is
split into salary, equity, bonus, and benefits/perks fields so salary ranges can
feed `JobPosting.baseSalary` truthfully without mixing in equity or bonus copy.
Public job intake stays shallow and lead-first. The strict content-quality gate
only applies when private reviewed rows are activated as paid `standard`,
`featured`, or `sponsored` listings.

Before a release, validate the jobs schema against local, dev, and production
D1. Remote checks require a Cloudflare API token with D1 read access:

```bash
pnpm --filter web db:migrate:local
pnpm validate:d1-jobs -- --local
CLOUDFLARE_API_TOKEN=... pnpm validate:d1-jobs -- --remote --env dev
CLOUDFLARE_API_TOKEN=... pnpm validate:d1-jobs -- --remote
```

Reviewed jobs are managed through the token-protected admin API and CLI, never
through public repository seed files:

```bash
ADMIN_API_TOKEN=... pnpm jobs:admin health --base-url https://dev.heyclau.de
ADMIN_API_TOKEN=... pnpm jobs:admin upsert --base-url https://dev.heyclau.de --file job.json
ADMIN_API_TOKEN=... pnpm jobs:admin transition --base-url https://dev.heyclau.de --slug example-role --action activate
ADMIN_API_TOKEN=... pnpm jobs:check-sources -- --base-url https://dev.heyclau.de
ADMIN_API_TOKEN=... pnpm jobs:check-sources -- --base-url https://dev.heyclau.de --apply
```

The source checker reads active and stale-review jobs. Healthy source pages are
revalidated, first failed checks move to `stale_pending_review`, and repeated
failures are closed. Healthy stale-review jobs reactivate only when the live
source check and public exposure gate both pass. Shallow active rows, source
mismatches, closed source pages, or missing apply signals are kept out of public
jobs, sitemap coverage, and `JobPosting` JSON-LD. See
`docs/jobs-revenue-ops.md` for the lead review, scheduled source revalidation,
enrichment, Polar handoff, and follow-up templates.

## Build/deploy commands

These are the project-standard commands:

```bash
pnpm --filter web deploy:prod
```

That command runs:

1. registry artifact generation
2. `vite build`, which emits `dist/client` and `dist/server/index.mjs`
3. `wrangler deploy --config wrangler.jsonc --env ""`

Development deploy:

```bash
pnpm --filter web deploy:dev
```

That command targets `heyclaude-dev` with:

```bash
wrangler deploy --config wrangler.jsonc --env dev
```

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

PR previews must pass artifact validation before merge:

```bash
pnpm validate:deployment-artifacts -- --base-url https://<preview-host>
```

CI resolves the preview URL automatically from the Cloudflare GitHub integration.
GitHub Actions does not deploy the Worker and does not need Cloudflare write
tokens. For same-repo web, registry, or MCP PRs, missing GitHub Deployment or
status URL evidence is a failed check, not an allow-missing pass.
`DEPLOYMENT_ARTIFACT_BASE_URL` is only a local escape hatch for the validation
script, not the pull-request merge gate.

## Newsletter (Resend)

Set secrets/vars in Cloudflare:

```bash
pnpm --filter web exec wrangler secret put RESEND_API_KEY
pnpm --filter web exec wrangler secret put RESEND_SEGMENT_ID
pnpm --filter web exec wrangler secret put RESEND_WEBHOOK_SECRET
pnpm --filter web exec wrangler secret put DISCORD_WEBHOOK_URL
```

Public vars (non-secret), set in Cloudflare dashboard for each worker environment:

These names are preserved for deployment compatibility even though the app is no
longer a Next.js app.

- `NEXT_PUBLIC_DISCORD_URL`
- `NEXT_PUBLIC_TWITTER_URL`
- `NEXT_PUBLIC_POLAR_SPONSORED_JOB_URL`
- `NEXT_PUBLIC_POLAR_FEATURED_JOB_URL`
- `NEXT_PUBLIC_POLAR_JOB_BOARD_URL`
- `VITE_SUBMISSION_GATE_URL` or `NEXT_PUBLIC_SUBMISSION_GATE_URL` set to the
  submission-gate Worker origin:
  `https://submission-gate.heyclau.de`.
- `VITE_UMAMI_WEBSITE_ID` and `UMAMI_WEBSITE_ID` set to the Umami website ID.
- `VITE_UMAMI_ALLOWED_HOSTS` set to production hostnames that should emit
  browser analytics, for example `heyclau.de,www.heyclau.de`.
- `UMAMI_UPSTREAM_URL` set to the Umami instance origin and
  `UMAMI_ALLOWED_UPSTREAM_ORIGINS` set to the allowed upstream origin. Browser
  analytics is emitted by bundled first-party code and collector posts are
  proxied through `/u/api/send`; the site does not proxy or execute the upstream
  Umami tracker script as same-origin JavaScript.

Content submission writes are routed through the private submission gate; the
public website only runs preflight and hands the contributor to GitHub auth.

Required secrets, per environment:

```bash
pnpm --filter web exec wrangler secret put ADMIN_API_TOKEN
```

The submission-gate Worker also needs GitHub App secrets in its own Cloudflare
environment. `GITHUB_APP_PRIVATE_KEY` must be PKCS#8 PEM, beginning with
`-----BEGIN PRIVATE KEY-----`. Convert a GitHub RSA private key before storing
it if needed:

```bash
openssl pkcs8 -topk8 -nocrypt -in github-app.pem -out github-app-pkcs8.pem
```

For local development, copy `.dev.vars.example` to `.dev.vars` and fill values.

Newsletter emails (confirm, welcome, weekly digest) are generated in-worker from
`apps/web/src/lib/newsletter-emails.ts` — a single design-system token source, no
React Email or template-sync step. Sending is automated: the confirm email on
signup (`api/newsletter/subscribe`), the welcome email on confirm
(`api/public/newsletter/confirm`), and the Weekly Brief: its Friday draft is
generated by the `scheduled-brief-draft` GitHub Actions workflow, and the Worker's
6-hourly and Sunday crons (`plugins/newsletter-digest-scheduled.ts`) send the
maintainer preview and the approved issue. Required Worker secrets:
`RESEND_API_KEY`, `RESEND_SEGMENT_ID`, `RESEND_FROM` (a Resend-verified sender,
e.g. `…@mail.heyclau.de`), and `NEWSLETTER_CONFIRM_SECRET`; optionally
`RESEND_WEBHOOK_SECRET` + `DISCORD_WEBHOOK_URL` for the subscriber webhook.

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
- Dev worker (`heyclaude-dev`): map to dedicated development branch
- Environment vars/secrets: configure per worker environment in Cloudflare dashboard
