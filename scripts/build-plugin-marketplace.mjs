#!/usr/bin/env node
// Builds a plugin marketplace from first-party skill, agent and command entries.
// Pure logic is in lib/plugin-marketplace.mjs.
//
//   node scripts/build-plugin-marketplace.mjs --out dist/plugin-marketplace
//   node scripts/build-plugin-marketplace.mjs --check dist/plugin-marketplace
//   node scripts/build-plugin-marketplace.mjs --list        write .claude-plugin/marketplace.json
//   node scripts/build-plugin-marketplace.mjs --check-list  fail when that file is out of date
//   claude plugin validate dist/plugin-marketplace
//
// .github/workflows/publish-plugin-marketplace.yml publishes the build to the
// `marketplace` branch.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";
import { skillPageInstallCommand } from "@heyclaude/registry/presentation";

import { pageSkillPackage } from "./lib/agent-skills-index.mjs";
import {
  buildMarketplace,
  checkMarketplaceFiles,
} from "./lib/plugin-marketplace.mjs";
import { readSkillPackages } from "./lib/skill-packages.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const FIRST_PARTY_AUTHORS = ["JSONbored"];

function readEntries() {
  const entries = [];
  const packages = new Map(
    readSkillPackages(path.join(repoRoot, "content/skills")).map((skill) => [
      skill.slug,
      skill,
    ]),
  );
  // The files a skill's page installs: its package, or one made from the page.
  const skillFiles = (entry) => {
    const fromPage =
      entry.installCommand === skillPageInstallCommand(entry.slug);
    return (
      packages.get(entry.slug) ?? (fromPage ? pageSkillPackage(entry) : null)
    )?.files;
  };
  for (const category of ["agents", "commands", "skills"]) {
    const folder = path.join(repoRoot, "content", category);
    for (const file of fs.readdirSync(folder).sort()) {
      if (!file.endsWith(".mdx")) continue;
      const { data, content } = parseSafeFrontmatter(
        fs.readFileSync(path.join(folder, file), "utf8"),
      );
      const entry = {
        ...data,
        category,
        slug: data.slug || file.replace(/\.mdx$/, ""),
        body: content.trim(),
      };
      if (category === "skills") entry.skillFiles = skillFiles(entry);
      entries.push(entry);
    }
  }
  return entries;
}

function readTree(root, folder = "") {
  return fs
    .readdirSync(path.join(root, folder), { withFileTypes: true })
    .flatMap((item) => {
      const relative = folder ? `${folder}/${item.name}` : item.name;
      if (item.isDirectory()) return readTree(root, relative);
      return [
        {
          path: relative,
          content: fs.readFileSync(path.join(root, relative), "utf8"),
        },
      ];
    });
}

function finish(problems) {
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  if (problems.length === 0)
    process.stdout.write("Marketplace is consistent\n");
  process.exit(problems.length === 0 ? 0 : 1);
}

const checkFlag = process.argv.indexOf("--check");
if (checkFlag > -1) {
  const checkDir = path.resolve(process.argv[checkFlag + 1] ?? "");
  finish(
    fs.existsSync(checkDir)
      ? checkMarketplaceFiles(readTree(checkDir))
      : [`${checkDir} does not exist`],
  );
}

const result = buildMarketplace(readEntries(), {
  firstPartyAuthors: FIRST_PARTY_AUTHORS,
});

// The list on the main branch. A pull request that adds, renames or removes one
// of our entries has to update it. A description may lag until the next update.
const listPath = path.join(repoRoot, ".claude-plugin/marketplace.json");
if (process.argv.includes("--list")) {
  fs.mkdirSync(path.dirname(listPath), { recursive: true });
  fs.writeFileSync(listPath, result.list);
  process.exit(0);
}
if (process.argv.includes("--check-list")) {
  const withoutDescriptions = (list) =>
    JSON.stringify(JSON.parse(list), (key, value) =>
      key === "description" ? undefined : value,
    );
  const current = withoutDescriptions(fs.readFileSync(listPath, "utf8"));
  finish([
    ...checkMarketplaceFiles(result.files),
    ...(current === withoutDescriptions(result.list)
      ? []
      : [
          ".claude-plugin/marketplace.json is out of date. Run: pnpm generate:marketplace",
        ]),
  ]);
}

const outFlag = process.argv.indexOf("--out");
const outDir = path.resolve(
  outFlag > -1 ? process.argv[outFlag + 1] : "dist/plugin-marketplace",
);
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
