#!/usr/bin/env node
// Saves the results of a check in the site's D1 table `server_checks`:
//
//   CLOUDFLARE_API_TOKEN=... node scripts/server-check/store.mjs <folder with results>
//
// The results come from jobs that ran programs of others. This reads them as
// data, and it imports no dependency, so the token meets no other code.
import fs from "node:fs";
import path from "node:path";

import {
  checkReport,
  rowsFromResults,
  SAVE_SERVER_CHECKS,
  SILENT_SERVERS_QUERY,
} from "../lib/server-checks.mjs";
import { querySiteDb, rowsOf } from "../lib/site-d1.mjs";

const files = fs
  .readdirSync(process.argv[2], { recursive: true })
  .filter((name) => path.basename(name) === "results.json");
const slugs = new Set(
  fs
    .readdirSync("content/mcp")
    .filter((name) => name.endsWith(".mdx"))
    .map((name) => name.slice(0, -4)),
);
const rows = files.flatMap((name) => {
  try {
    const text = fs.readFileSync(path.join(process.argv[2], name), "utf8");
    return rowsFromResults(JSON.parse(text), slugs);
  } catch {
    console.log(`::warning::${files.indexOf(name)}: not a result`);
    return [];
  }
});
if (!rows.length) throw new Error("There is no result to save.");

rowsOf(
  await querySiteDb(SAVE_SERVER_CHECKS, [JSON.stringify(rows)]),
  "a confirmation",
);
const [first] = rows.map(({ at }) => at).sort();
const silent = rowsOf(
  await querySiteDb(SILENT_SERVERS_QUERY, [first]),
  "the silent servers",
);
const report = checkReport(rows, silent);
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY)
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
