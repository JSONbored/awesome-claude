#!/usr/bin/env node
// Builds a Claude Code plugin marketplace from first-party agent and command
// entries. Pure logic is in lib/plugin-marketplace.mjs.
//
//   node scripts/build-plugin-marketplace.mjs --out dist/plugin-marketplace
//   claude plugin validate dist/plugin-marketplace

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import matter from "gray-matter";

import { buildMarketplace } from "./lib/plugin-marketplace.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const FIRST_PARTY_AUTHORS = ["JSONbored"];

function readEntries() {
  const entries = [];
  for (const category of ["agents", "commands"]) {
    const folder = path.join(repoRoot, "content", category);
    for (const file of fs.readdirSync(folder).sort()) {
      if (!file.endsWith(".mdx")) continue;
      const { data, content } = matter(
        fs.readFileSync(path.join(folder, file), "utf8"),
      );
      entries.push({
        ...data,
        category,
        slug: data.slug || file.replace(/\.mdx$/, ""),
        body: content.trim(),
      });
    }
  }
  return entries;
}

const outFlag = process.argv.indexOf("--out");
const outDir = path.resolve(
  outFlag > -1 ? process.argv[outFlag + 1] : "dist/plugin-marketplace",
);

const result = buildMarketplace(readEntries(), {
  firstPartyAuthors: FIRST_PARTY_AUTHORS,
});
fs.rmSync(outDir, { recursive: true, force: true });
for (const file of result.files) {
  const target = path.join(outDir, file.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, file.content);
}
process.stdout.write(
  `Wrote ${result.plugins.length} plugins to ${path.relative(repoRoot, outDir)}\n`,
);
for (const skip of result.skipped)
  process.stdout.write(`Skipped ${skip.entry}: ${skip.reason}\n`);
