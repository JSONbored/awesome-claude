#!/usr/bin/env node
// Writes the answers of the listed MCP servers for a deploy build:
//
//   CLOUDFLARE_API_TOKEN=... node scripts/fetch-server-checks.mjs <output.json>
//
// They are from the site's D1 table `server_checks`. A failure prints a warning
// and exits 0 without a file, and the build then ships without them.
import fs from "node:fs";

import { SERVER_CHECKS_QUERY, serverChecksFile } from "./lib/server-checks.mjs";
import { querySiteDb } from "./lib/site-d1.mjs";

try {
  const file = serverChecksFile(
    await querySiteDb(SERVER_CHECKS_QUERY),
    new Date().toISOString(),
  );
  fs.writeFileSync(process.argv[2], `${JSON.stringify(file)}\n`);
  console.log(
    `Wrote the answers of ${Object.keys(file.checks).length} servers`,
  );
} catch (error) {
  console.log(`::warning::Server checks skipped: ${error.message}`);
}
