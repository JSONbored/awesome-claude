#!/usr/bin/env node
// Publish Claude, MCP and agent roles from the public job boards of the
// employers in scripts/data/job-boards.json, and keep them true to those
// boards: a role still listed is revalidated, one that left is closed.
//
//   node scripts/discover-ats-jobs.mjs --dry-run [--output report.json]
//   node scripts/discover-ats-jobs.mjs --apply --base-url https://heyclau.de
//
// --dry-run reads the boards and, when a token is set, the current listings,
// and prints the plan without writing. --apply needs ADMIN_API_TOKEN (or
// JOBS_ADMIN_API_TOKEN / LEADS_ADMIN_TOKEN).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  BOARD_URLS,
  DEFAULT_TOTAL_CAP,
  parseBoard,
  planImport,
  validateBoardsConfig,
} from "./lib/ats-jobs.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT, "scripts/data/job-boards.json");
const STATUSES = [
  "active",
  "stale_pending_review",
  "closed",
  "archived",
  "draft",
  "pending_review",
];
const BOARD_TIMEOUT_MS = 20_000;

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      args[arg.slice(2)] = next;
      index += 1;
    } else {
      args[arg.slice(2)] = "1";
    }
  }
  return args;
}

function token() {
  return (
    process.env.JOBS_ADMIN_API_TOKEN ||
    process.env.ADMIN_API_TOKEN ||
    process.env.LEADS_ADMIN_TOKEN ||
    ""
  );
}

async function adminFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token()}`,
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      `${options.method || "GET"} ${url}: ${response.status} ${JSON.stringify(payload)}`,
    );
  return payload;
}

async function listExisting(baseUrl) {
  const entries = [];
  for (const status of STATUSES) {
    for (let offset = 0; ; offset += 100) {
      const url = new URL(`${baseUrl}/api/admin/jobs`);
      url.searchParams.set("status", status);
      url.searchParams.set("limit", "100");
      url.searchParams.set("offset", String(offset));
      const page = (await adminFetch(url.href)).entries ?? [];
      entries.push(...page);
      if (page.length < 100) break;
    }
  }
  return entries;
}

export async function fetchBoard(company, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(
      BOARD_URLS[company.provider](company.board),
      {
        headers: {
          accept: "application/json",
          "user-agent": "heyclaude-jobs (+https://heyclau.de/jobs)",
        },
        signal: AbortSignal.timeout(BOARD_TIMEOUT_MS),
      },
    );
    if (!response.ok)
      return { company, postings: [], error: `HTTP ${response.status}` };
    return {
      company,
      postings: parseBoard(company.provider, await response.json()),
    };
  } catch (error) {
    return {
      company,
      postings: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function run(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const apply = args.apply === "1";
  const baseUrl = String(
    args["base-url"] ||
      process.env.HEYCLAUDE_ADMIN_BASE_URL ||
      "https://heyclau.de",
  ).replace(/\/$/, "");
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const errors = validateBoardsConfig(config);
  if (errors.length) throw new Error(`job-boards.json: ${errors.join("; ")}`);
  if (apply && !token())
    throw new Error("--apply needs ADMIN_API_TOKEN or JOBS_ADMIN_API_TOKEN.");

  const boards = await Promise.all(
    config.companies.map((company) => fetchBoard(company)),
  );
  const existing = token() ? await listExisting(baseUrl) : [];
  const checkedAt = new Date().toISOString();
  const plan = planImport({
    boards,
    existing,
    checkedAt,
    totalCap: config.totalCap ?? DEFAULT_TOTAL_CAP,
  });

  const failures = [];
  if (apply) {
    for (const listing of plan.publish) {
      await adminFetch(`${baseUrl}/api/admin/jobs`, {
        method: "POST",
        body: JSON.stringify(listing),
      }).catch((error) =>
        failures.push({
          slug: listing.slug,
          action: "publish",
          error: error.message,
        }),
      );
    }
    const transitions = [
      ...plan.close.map((slug) => [slug, "close"]),
      ...plan.retired.map((slug) => [slug, "close"]),
      ...plan.revalidate.map((slug) => [slug, "revalidate"]),
      ...plan.reactivate.map((slug) => [slug, "reactivate"]),
    ];
    for (const [slug, action] of transitions) {
      await adminFetch(`${baseUrl}/api/admin/jobs`, {
        method: "PATCH",
        body: JSON.stringify({ slug, action, checkedAt }),
      }).catch((error) =>
        failures.push({ slug, action, error: error.message }),
      );
    }
  }

  const report = {
    checkedAt,
    apply,
    baseUrl,
    knownListings: existing.length,
    boards: boards.map(({ company, postings, error }) => ({
      company: company.slug,
      postings: postings.length,
      ...(error ? { error } : {}),
    })),
    publish: plan.publish.map(({ slug, title, companyName }) => ({
      slug,
      title,
      companyName,
    })),
    close: plan.close,
    retired: plan.retired,
    revalidate: plan.revalidate.length,
    reactivate: plan.reactivate,
    skipped: plan.skipped,
    failures,
  };
  const serialized = JSON.stringify(report, null, 2);
  if (args.output) fs.writeFileSync(args.output, `${serialized}\n`);
  console.log(serialized);
  // A board that fails to load closes nothing, so one failure is reported but
  // not fatal; every board failing, or any write failing, is.
  if (failures.length || boards.every((board) => board.error))
    process.exitCode = 1;
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
