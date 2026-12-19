#!/usr/bin/env node
// Writes the source-repo signals file for a deploy build:
//
//   CLOUDFLARE_API_TOKEN=... node scripts/fetch-source-repo-signals.mjs <output.json>
//
// It reads the site's D1 table `source_repo_signals` over Cloudflare's REST API
// with one SELECT. It imports nothing outside this repository's scripts/lib, so
// the step that holds the token runs no dependency code.
//
// Stars are optional: any failure prints a warning and exits 0 without a file,
// and the build then ships without them.
import fs from "node:fs";
import path from "node:path";

import {
  signalsFileFromD1Response,
  SOURCE_REPO_SIGNALS_QUERY,
  summarizeD1SignalRows,
} from "./lib/source-repo-signals-file.mjs";

const ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID ?? "918f0f0e2eb26709d1cf4fb76085c8fb";
const DATABASE_ID =
  process.env.SITE_DB_ID ?? "2897db33-c0c7-4d15-af73-618cb83a0a33";

function warn(message) {
  console.log(`::warning::Source repo signals skipped: ${message}`);
}

async function main() {
  const output = process.argv[2];
  if (!output) {
    console.error("Usage: fetch-source-repo-signals.mjs <output.json>");
    process.exitCode = 2;
    return;
  }
  const token = process.env.CLOUDFLARE_API_TOKEN ?? "";
  if (!token) return warn("CLOUDFLARE_API_TOKEN is not set.");

  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ sql: SOURCE_REPO_SIGNALS_QUERY }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const payload = await response.json().catch(() => null);
    if (!response.ok && !payload)
      throw new Error(`D1 answered ${response.status}.`);
    const file = signalsFileFromD1Response(payload, new Date().toISOString());
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, `${JSON.stringify(file)}\n`);
    for (const line of summarizeD1SignalRows(payload)) console.log(line);
    console.log(
      `Wrote signals for ${Object.keys(file.signals).length} repos to ${output}`,
    );
  } catch (error) {
    warn(String(error?.message || error));
  }
}

await main();
