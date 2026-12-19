#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

import { sponsorBookingSql } from "./lib/sponsor-booking.mjs";

const file = process.argv[2];
if (!file || file === "--help") {
  console.log(`Usage:
  pnpm sponsors:booking booking.json

Checks one booking and prints the statement that records it. Nothing is
written: review the statement, then run it against the site database with
  pnpm --filter web exec wrangler d1 execute SITE_DB --remote --command "<statement>"

booking.json:
  {
    "sponsor": "company-slug",
    "campaign": "company-2027-01",
    "name": "Company",
    "description": "One line of approved copy.",
    "url": "https://company.example/product",
    "entries": ["mcp:their-server", "skills:their-skill"],
    "logo": "/sponsors/company.svg",
    "startsAt": "2027-01-01T00:00:00Z",
    "expiresAt": "2027-01-31T00:00:00Z",
    "provider": "stripe",
    "receipt": "in_..."
  }
"entries" and "logo" are optional.`);
  process.exit(file ? 0 : 1);
}

const root = process.cwd();
try {
  const sql = sponsorBookingSql(JSON.parse(fs.readFileSync(file, "utf8")), {
    hasEntry: (category, slug) =>
      fs.existsSync(path.join(root, "content", category, `${slug}.mdx`)),
    hasLogo: (logo) => fs.existsSync(path.join(root, "apps/web/public", logo)),
  });
  console.log(sql);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
