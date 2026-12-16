#!/usr/bin/env node
// Reads the GitHub repository each submitted entry names and reports what a
// reviewer checks by hand: referral links in the README, a repository or owner
// account created days ago, an archived repository or a fork. Report only.
// It talks to api.github.com and nothing else, and runs no submitted code.
//
//   node scripts/scan-submission-destination.mjs --pr 6193
//   node scripts/scan-submission-destination.mjs --file content/mcp/example.mdx

import fs from "node:fs";

import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";

import {
  entryRepositories,
  renderDestinationReport,
  scanRepository,
} from "./lib/destination-scan.mjs";

const API = "https://api.github.com";
const CONTENT_FILE = /^content\/[^/]+\/[^/]+\.mdx$/i;
const MAX_ENTRIES = 5;

function parseArgs(argv) {
  const args = { pr: "", files: [], repo: "", markdown: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--pr") args.pr = argv[(index += 1)] ?? "";
    else if (flag === "--file") args.files.push(argv[(index += 1)] ?? "");
    else if (flag === "--repo") args.repo = argv[(index += 1)] ?? "";
    else if (flag === "--markdown") args.markdown = argv[(index += 1)] ?? "";
  }
  return args;
}

async function github(pathname, accept = "application/vnd.github+json") {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  const response = await fetch(`${API}${pathname}`, {
    headers: {
      accept,
      "user-agent": "heyclaude-destination-scan",
      "x-github-api-version": "2022-11-28",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`GitHub answered ${response.status} for ${pathname}`);
  return accept.includes("raw") ? response.text() : response.json();
}

const segment = encodeURIComponent;

async function pullRequestEntries(repository, number) {
  const pull = await github(`/repos/${repository}/pulls/${segment(number)}`);
  if (!pull) throw new Error(`Pull request ${number} was not found.`);
  const files = await github(
    `/repos/${repository}/pulls/${segment(number)}/files?per_page=100`,
  );
  const entries = [];
  for (const file of files ?? []) {
    if (!CONTENT_FILE.test(file.filename) || file.status === "removed")
      continue;
    if (entries.length >= MAX_ENTRIES) break;
    const filePath = file.filename.split("/").map(segment).join("/");
    const content = await github(
      `/repos/${repository}/contents/${filePath}?ref=${segment(pull.head.sha)}`,
      "application/vnd.github.raw+json",
    );
    entries.push({ file: file.filename, content: content ?? "" });
  }
  return entries;
}

async function scanEntry({ file, content }) {
  let data = {};
  try {
    data = parseSafeFrontmatter(content).data ?? {};
  } catch {
    return { file, repositories: [] };
  }
  const repositories = [];
  for (const repo of entryRepositories(data)) {
    const base = `/repos/${segment(repo.owner)}/${segment(repo.repo)}`;
    const repository = await github(base);
    const [owner, readme] = repository
      ? await Promise.all([
          github(`/users/${segment(repo.owner)}`),
          github(`${base}/readme`, "application/vnd.github.raw+json"),
        ])
      : [null, null];
    repositories.push(scanRepository({ repo, repository, owner, readme }));
  }
  return { file, repositories };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repository =
    args.repo || process.env.GITHUB_REPOSITORY || "JSONbored/awesome-claude";
  const entries = args.pr
    ? await pullRequestEntries(repository, args.pr)
    : args.files.map((file) => ({
        file,
        content: fs.readFileSync(file, "utf8"),
      }));
  const results = [];
  for (const entry of entries) results.push(await scanEntry(entry));
  const report = renderDestinationReport(results);
  if (args.markdown) fs.writeFileSync(args.markdown, `${report}\n`);
  else console.log(report);
}

await main();
