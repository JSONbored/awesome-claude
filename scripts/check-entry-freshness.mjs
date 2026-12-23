#!/usr/bin/env node
// Checks what every listed entry depends on outside this repository: its
// links, the package its install command runs and its remote MCP endpoints.
// Report only: it never edits content. Pure logic is in lib/entry-freshness.mjs.
//
//   node scripts/check-entry-freshness.mjs --output report.json --markdown report.md
//   node scripts/check-entry-freshness.mjs --category mcp --limit 20

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { inspectPage, healthReport } from "./lib/catalog-health.mjs";
import matter from "gray-matter";

import {
  ENDPOINT_PROBE,
  classifyPackage,
  classifyReadme,
  isImplausible,
  classifyResponse,
  entryTargets,
  renderFreshnessReport,
  saysGone,
  summarizeFreshness,
  targetUrl,
} from "./lib/entry-freshness.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const contentRoot = path.join(repoRoot, "content");

const USER_AGENT = "heyclaude-entry-freshness (+https://heyclau.de)";
const TIMEOUT_MS = 20_000;
const CONCURRENCY = 12;
// One request at a time per host, spaced out, so no site sees a burst.
const HOST_GAP_MS = 400;

function parseArgs(argv) {
  const args = { output: "", markdown: "", category: "", limit: 0 };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--output") args.output = argv[(index += 1)] ?? "";
    else if (flag === "--markdown") args.markdown = argv[(index += 1)] ?? "";
    else if (flag === "--category") args.category = argv[(index += 1)] ?? "";
    else if (flag === "--limit") args.limit = Number(argv[(index += 1)]) || 0;
  }
  return args;
}

function readEntries(category) {
  const entries = [];
  for (const dir of fs.readdirSync(contentRoot).sort()) {
    if (category && dir !== category) continue;
    const folder = path.join(contentRoot, dir);
    if (!fs.statSync(folder).isDirectory()) continue;
    for (const file of fs.readdirSync(folder).sort()) {
      if (!file.endsWith(".mdx")) continue;
      const { data, content } = matter(
        fs.readFileSync(path.join(folder, file), "utf8"),
      );
      entries.push({
        ...data,
        body: content,
        category: dir,
        slug: data.slug || file.replace(/\.mdx$/, ""),
      });
    }
  }
  return entries;
}

const hostQueues = new Map();

// Chain requests to one host so they run in turn with a gap between them.
function onHost(url, task) {
  const host = new URL(url).hostname;
  const previous = hostQueues.get(host) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(task)
    .finally(() => new Promise((resolve) => setTimeout(resolve, HOST_GAP_MS)));
  hostQueues.set(host, next);
  return next;
}

async function request(url, wantsJson, probe) {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      method: probe?.method ?? "GET",
      body: probe?.body,
      headers: {
        "user-agent": USER_AGENT,
        accept: wantsJson ? "application/json" : "text/html,*/*",
        ...probe?.headers,
      },
    });
    const record =
      wantsJson && response.ok ? await response.json().catch(() => null) : null;
    const signals =
      !wantsJson && !probe ? await inspectPage(response) : undefined;
    if (!record && !response.bodyUsed)
      await response.body?.cancel().catch(() => {});
    return { status: response.status, url: response.url, record, signals };
  } catch (error) {
    return { errorCode: error?.cause?.code || error?.name || "error" };
  }
}

// One request, repeated once when the answer settles nothing (a timeout, a
// rate limit, a server error).
async function ask(url, wantsJson, probe) {
  const first = await request(url, wantsJson, probe);
  const settled = first.status && first.status < 500 && first.status !== 429;
  return settled ? first : request(url, wantsJson, probe);
}

// An MCP endpoint is asked the protocol's first message. Only when that says
// "gone" is it asked again with a plain GET, which is what an older SSE
// endpoint answers; it counts as gone when both say so.
async function askEndpoint(url) {
  const posted = await ask(url, false, ENDPOINT_PROBE);
  if (!saysGone(posted) || posted.errorCode) return posted;
  const fetched = await ask(url, false);
  return saysGone(fetched) ? posted : fetched;
}

async function requestText(url) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": USER_AGENT },
    });
    return { status: response.status, text: await response.text() };
  } catch {
    return {};
  }
}

async function askReadme(url, isLink = false) {
  const first = await requestText(url);
  const settled = first.status && first.status < 500 && first.status !== 429;
  const answer = settled ? first : await requestText(url);
  // A link in the repository comes as the path of the file that it leads to.
  const path = /^[\w./-]+\.md$/i.exec(answer.text?.trim() ?? "")?.[0];
  return path && !isLink ? askReadme(new URL(path, url).href, true) : answer;
}

const cache = new Map();

function check(target) {
  const url = targetUrl(target);
  const isPackage = target.kind === "npm" || target.kind === "pypi";
  // The registry record is the same for every pinned version of a package.
  const key = `${isPackage ? "json" : target.kind}:${url}`;
  if (!cache.has(key))
    cache.set(
      key,
      onHost(url, () =>
        target.kind === "endpoint"
          ? askEndpoint(url)
          : target.kind === "readme"
            ? askReadme(url)
            : ask(url, isPackage),
      ),
    );
  return cache.get(key).then((answer) => {
    if (target.kind === "readme") return classifyReadme(answer);
    const verdict = classifyResponse(target, answer);
    return isPackage && verdict.state === "ok"
      ? classifyPackage(target, answer.record)
      : { ...verdict, signals: answer.signals };
  });
}

async function runPool(items, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let entries = readEntries(args.category);
  if (args.limit) entries = entries.slice(0, args.limit);

  // A runner with no working network would report every entry as broken.
  const control = await request("https://registry.npmjs.org/-/ping", false);
  if (control.status !== 200)
    throw new Error(
      `Network control check failed (${control.status ?? control.errorCode}); not checking entries.`,
    );

  const jobs = entries.flatMap((entry) =>
    entryTargets(entry).map((target) => ({ entry, target })),
  );
  process.stderr.write(
    `Checking ${jobs.length} resources across ${entries.length} entries\n`,
  );

  const results = await runPool(jobs, async ({ entry, target }) => {
    const verdict = await check(target);
    return {
      category: entry.category,
      slug: entry.slug,
      target,
      state: verdict.state,
      detail: verdict.detail,
      signals: verdict.signals,
    };
  });

  const summary = summarizeFreshness(results);
  if (isImplausible(summary))
    throw new Error(
      `${summary.counts.broken} of ${summary.checked} resources look broken, which points at the runner and not the entries; no report written.`,
    );
  const previous = process.env.PREVIOUS_FRESHNESS_REPORT
    ? JSON.parse(fs.readFileSync(process.env.PREVIOUS_FRESHNESS_REPORT, "utf8"))
        .health?.snapshot
    : undefined;
  const health = healthReport(entries, results, previous);
  const date = new Date().toISOString().slice(0, 10);
  const markdown = renderFreshnessReport(summary, { date });
  if (args.output)
    fs.writeFileSync(
      args.output,
      `${JSON.stringify({ date, ...summary, health }, null, 2)}\n`,
    );
  if (args.markdown) fs.writeFileSync(args.markdown, markdown);
  process.stdout.write(markdown);
}

await main();
