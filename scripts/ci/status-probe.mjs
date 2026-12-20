// Checks the public services once and records the result in the site database, for https://heyclau.de/status.
// Run by .github/workflows/status-probe.yml. Needs no install: Node's own fetch, and D1 over its REST API with
// CLOUDFLARE_API_TOKEN (Account › D1 › Edit). With STATUS_PROBE_DRY_RUN=1 it prints the statements and writes nothing.
import {
  checkServiceWithRetry,
  STATUS_PROBE_SERVICES,
  statusProbeStatements,
} from "../lib/status-probe-lib.mjs";

const ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID ?? "918f0f0e2eb26709d1cf4fb76085c8fb";
// heyclaude-votes, the SITE_DB binding in apps/web/wrangler.jsonc.
const DATABASE_ID =
  process.env.SITE_DB_ID ?? "2897db33-c0c7-4d15-af73-618cb83a0a33";
const dryRun = process.env.STATUS_PROBE_DRY_RUN === "1";
const apiToken = process.env.CLOUDFLARE_API_TOKEN ?? "";

async function runSql(sql) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sql }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const message = payload?.errors?.[0]?.message ?? "no error message";
    throw new Error(`D1 HTTP ${response.status}: ${message}`);
  }
}

const results = await Promise.all(
  STATUS_PROBE_SERVICES.map((s) => checkServiceWithRetry(s)),
);
for (const result of results) {
  console.log(
    `${result.ok ? "up  " : "DOWN"} ${result.id.padEnd(6)} ${result.latencyMs} ms ${result.detail}`,
  );
}
const statements = statusProbeStatements(results, new Date().toISOString());
if (dryRun) {
  for (const statement of statements) console.log(statement);
} else {
  if (!apiToken) {
    console.error(
      "CLOUDFLARE_API_TOKEN is not set (it needs Account › D1 › Edit)",
    );
    process.exit(1);
  }
  for (const statement of statements) await runSql(statement);
  console.log(`recorded ${results.length} checks`);
}
