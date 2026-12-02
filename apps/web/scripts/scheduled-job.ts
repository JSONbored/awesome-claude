// Runs one of the site's registry-wide scheduled jobs outside the Worker (GitHub Actions, .github/workflows/
// scheduled-jobs.yml), with the same code the Worker's crons ran: lib/scheduled-jobs.server.ts. D1 is reached over
// its REST API (lib/d1-http.ts) with CLOUDFLARE_API_TOKEN, which needs Account › D1 › Edit.
//
// Usage: pnpm exec tsx apps/web/scripts/scheduled-job.ts <source-repo-signals|indexnow|brief-generate>
// Run from the repository root after `pnpm --filter web run generate:registry` (the directory index is read from
// apps/web/public/data).
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { d1OverHttp } from "@/lib/d1-http";
import {
  runBriefDraftGeneration,
  runIndexNowSubmission,
  runSourceRepoSignalsRefresh,
} from "@/lib/scheduled-jobs.server";

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID ?? "918f0f0e2eb26709d1cf4fb76085c8fb";
// heyclaude-votes, the SITE_DB binding in apps/web/wrangler.jsonc.
const DATABASE_ID = process.env.SITE_DB_ID ?? "2897db33-c0c7-4d15-af73-618cb83a0a33";

const JOBS = {
  "source-repo-signals": { needsDb: true, run: () => runSourceRepoSignalsRefresh() },
  // IndexNow reads only the entries' own dates, so it runs without D1.
  indexnow: { needsDb: false, run: () => runIndexNowSubmission() },
  "brief-generate": { needsDb: true, run: () => runBriefDraftGeneration() },
} as const;

async function main() {
  const name = process.argv[2] as keyof typeof JOBS;
  const job = JOBS[name];
  if (!job) {
    console.error(`usage: scheduled-job.ts <${Object.keys(JOBS).join("|")}>`);
    process.exit(2);
  }
  const apiToken = process.env.CLOUDFLARE_API_TOKEN ?? "";
  if (job.needsDb && !apiToken) {
    console.error(`[${name}] CLOUDFLARE_API_TOKEN is not set (it needs Account › D1 › Edit)`);
    process.exit(1);
  }
  const env = {
    SITE_DB: job.needsDb
      ? d1OverHttp({ accountId: ACCOUNT_ID, databaseId: DATABASE_ID, apiToken })
      : undefined,
  };
  const request = new Request(`https://heyclau.de/__scheduled/${name}`);
  try {
    await runWithCloudflareRuntime(request, env, {}, () => job.run());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${name}] failed: ${message}`);
    if (/HTTP 40[13]/.test(message)) {
      console.error(
        `[${name}] CLOUDFLARE_API_TOKEN needs Account › D1 › Edit on account ${ACCOUNT_ID}`,
      );
    }
    process.exit(1);
  }
}

await main();
