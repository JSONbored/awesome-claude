import fs from "node:fs";
import path from "node:path";

const repoRoot = process.cwd();

const forbiddenPaths = [
  ".lovable",
  "apps/web/.lovable",
  "bun.lock",
  "apps/web/bun.lock",
  "apps/web/bunfig.toml",
  "apps/web/next.config.js",
  "apps/web/next.config.mjs",
  "apps/web/open-next.config.ts",
  "apps/web/open-next.config.js",
  "apps/web/src/app",
  "apps/web/src/mocks",
  "apps/web/public/data/content-index.json",
  "apps/web/src/data/curated-jobs.json",
  "apps/web/src/generated/content-category-spec.json",
  "apps/web/src/generated/legacy-vote-seed.json",
  "apps/web/src/data/signals.ts",
  "apps/web/src/lib/entry-presentation.ts",
  "apps/web/src/lib/llms-export.ts",
  "content/archive/legacy-data",
  "content/data/legacy-vote-seed.json",
  "scripts/content-schema.mjs",
  "scripts/export-legacy-vote-seed.mjs",
  "scripts/migrate-content.mjs",
  "scripts/normalize-skills-cross-platform.mjs",
  "scripts/remove-legacy-counters.mjs",
  "scripts/restore-collections-from-history.mjs",
  "scripts/restore-hooks-from-history.mjs",
  "scripts/restore-mcp-from-history.mjs",
  "scripts/restore-skills-from-history.mjs",
  "scripts/restore-statuslines-from-history.mjs",
  "scripts/submission-issue-lib.mjs",
  "scripts/test-all.mjs",
  "scripts/test-commercial-intake.mjs",
  "scripts/test-registry-artifacts.mjs",
  "scripts/test-seo-jsonld.mjs",
  "scripts/test-submission-intake.mjs",
];

const ignoredDirs = new Set([
  ".git",
  ".claude",
  ".next",
  "dist",
  "dist-ssr",
  "node_modules",
  "apps/web/public/data",
  "apps/web/public/downloads",
  "apps/web/src/generated",
  "integrations/raycast/node_modules",
  "reports",
]);

const ignoredFiles = new Set([
  "CHANGELOG.md",
  "apps/web/worker-configuration.d.ts",
  "apps/web/src/routeTree.gen.ts",
  "scripts/audit-content.mjs",
  "scripts/validate-content.mjs",
  "scripts/validate-codebase-clean.mjs",
  "tests/cleanup-policy.test.ts",
]);

const oldDomainPattern = new RegExp(
  `\\b${["claude", "pro"].join("")}\\.directory\\b`,
  "i",
);
const oldBrandPattern = new RegExp(
  `\\b${["Claude", " Pro ", "Directory"].join("")}\\b`,
);

const forbiddenPatterns = [
  {
    pattern: /\blegacy-vote-seed\b/,
    label: "legacy vote seed reference",
  },
  {
    pattern: /\bcontent-schema\.mjs\b/,
    label: "registry compatibility shim reference",
  },
  {
    pattern: /\bsubmission-issue-lib\.mjs\b/,
    label: "submission compatibility shim reference",
  },
  {
    pattern: oldDomainPattern,
    label: "old domain reference",
  },
  {
    pattern: oldBrandPattern,
    label: "old brand reference",
  },
  {
    pattern: /\[Script content from first example\]/,
    label: "placeholder script marker",
  },
  {
    pattern:
      /local stub|silent fail is fine for the demo|Submitted \(mock\)|Claim submitted \(mock\)/i,
    label: "public fixture-only behavior",
  },
  {
    pattern: /Indexed 12 min ago/,
    label: "hardcoded registry freshness claim",
  },
  {
    pattern: /updated 12m ago|2026-05-26 · 08:12 UTC|14-build trend/i,
    label: "hardcoded Atlas freshness or trend claim",
  },
  {
    pattern:
      /Checksum drift detected|New entries signed|Latest health probe completed/i,
    label: "seeded fake alert event",
  },
  {
    pattern: /\/feeds\/ecosystem\.json/,
    label: "broken ecosystem feed URL",
  },
  {
    pattern: /@\/mocks\b/,
    label: "production import from retired mocks namespace",
  },
  {
    pattern: /(?:upvotes|weeklyInstalls|trending):\s*Math\./,
    label: "derived fake public signal metric",
  },
  {
    pattern: /Array\.isArray\(payload\)\s*\?\s*payload/,
    label: "legacy array registry artifact reader",
  },
  {
    pattern: /if\s*\(\s*Array\.isArray\(payload\)\s*\)\s*return\s+payload/,
    label: "legacy array registry artifact reader",
  },
  {
    pattern: /\bjobs\.ashbyhq\.com\b/i,
    label: "public job listing source URL",
  },
];

const requiredTaskSections = [
  "Current Gate",
  "V2.1 Hardening",
  "Registry/API",
  "SEO + Content Quality",
  "UGC Growth",
  "Raycast",
  "Commercial Surfaces",
  "Testing/CI/Trunk",
  "Future Moat",
];

const forbiddenBenchmarkNames = [
  String.fromCharCode(
    99,
    117,
    114,
    115,
    111,
    114,
    46,
    100,
    105,
    114,
    101,
    99,
    116,
    111,
    114,
    121,
  ),
  String.fromCharCode(
    67,
    117,
    114,
    115,
    111,
    114,
    32,
    68,
    105,
    114,
    101,
    99,
    116,
    111,
    114,
    121,
  ),
];

const failures = [];

for (const relativePath of forbiddenPaths) {
  if (fs.existsSync(path.join(repoRoot, relativePath))) {
    failures.push(`Forbidden legacy path exists: ${relativePath}`);
  }
}

function shouldIgnore(relativePath) {
  if (ignoredFiles.has(relativePath)) return true;
  if (relativePath.startsWith("apps/web/public/data/")) return true;
  if (relativePath.startsWith("apps/web/public/downloads/")) return true;
  if (relativePath.startsWith("apps/web/src/generated/")) return true;
  if (relativePath.startsWith("integrations/raycast/node_modules/"))
    return true;
  return relativePath.split(path.sep).some((part) => ignoredDirs.has(part));
}

function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, item.name);
    const relativePath = path.relative(repoRoot, fullPath);
    if (shouldIgnore(relativePath)) continue;

    if (item.isDirectory()) {
      walk(fullPath);
      continue;
    }

    if (!item.isFile()) continue;
    const ext = path.extname(item.name).toLowerCase();
    const searchable =
      !ext ||
      [
        ".css",
        ".js",
        ".json",
        ".md",
        ".mdx",
        ".mjs",
        ".sql",
        ".ts",
        ".tsx",
        ".txt",
        ".yml",
        ".yaml",
      ].includes(ext);
    if (!searchable) continue;

    const source = fs.readFileSync(fullPath, "utf8");
    if (
      relativePath.startsWith("apps/web/src/") &&
      !relativePath.endsWith(".server.ts") &&
      !relativePath.endsWith(".server.tsx") &&
      !relativePath.includes("/generated/") &&
      /from\s+["']node:/.test(source)
    ) {
      failures.push(
        `${relativePath}: Node builtin import outside server-only module`,
      );
    }
    if (/@\/lib\/content(?=["'])/.test(source)) {
      failures.push(
        `${relativePath}: import content artifacts through content.server`,
      );
    }
    if (/@\/lib\/cloudflare-env(?=["'])/.test(source)) {
      failures.push(
        `${relativePath}: import Cloudflare runtime through cloudflare-env.server`,
      );
    }
    for (const { pattern, label } of forbiddenPatterns) {
      if (pattern.test(source)) failures.push(`${relativePath}: ${label}`);
    }
  }
}

walk(repoRoot);

const trunkConfig = path.join(repoRoot, ".trunk", "trunk.yaml");
if (!fs.existsSync(trunkConfig)) {
  failures.push("Tracked Trunk config is missing: .trunk/trunk.yaml");
}

const tasksPath = path.join(repoRoot, "TASKS.md");
const gitignore = fs.existsSync(path.join(repoRoot, ".gitignore"))
  ? fs.readFileSync(path.join(repoRoot, ".gitignore"), "utf8")
  : "";
if (!gitignore.split("\n").includes("TASKS.md")) {
  failures.push("TASKS.md must stay ignored as a local-only tracker");
}
if (fs.existsSync(tasksPath)) {
  const tasks = fs.readFileSync(tasksPath, "utf8");
  for (const section of requiredTaskSections) {
    if (!tasks.includes(`## ${section}`)) {
      failures.push(`TASKS.md is missing section: ${section}`);
    }
  }
  for (const forbiddenName of forbiddenBenchmarkNames) {
    if (tasks.toLowerCase().includes(forbiddenName.toLowerCase())) {
      failures.push("TASKS.md contains a forbidden internal benchmark name");
    }
  }

  // Kept in step with scripts/validate-tasks.mjs: both entry points
  // (`pnpm validate:clean` and `pnpm validate:tasks`) enforce one TASKS.md
  // policy, so a tracker that one rejects must not pass the other.
  const taskLines = tasks.split("\n");
  const completedLines = taskLines.filter((line) =>
    line.trim().startsWith("- [x]"),
  );
  if (!completedLines.length) {
    failures.push("TASKS.md has no completed items with evidence");
  }
  for (const line of completedLines) {
    if (!line.includes("Evidence:") || !line.includes("`")) {
      failures.push(`Completed TASKS.md item lacks command evidence: ${line}`);
    }
  }

  for (const line of taskLines.filter((entry) =>
    /^- \[[ ~]\]/.test(entry.trim()),
  )) {
    if (line.includes("Evidence:")) {
      failures.push(
        `Non-complete TASKS.md item should not claim evidence: ${line}`,
      );
    }
  }

  const scriptNames = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"),
  ).scripts;
  for (const scriptName of [
    "validate:clean",
    "validate:content:strict",
    "validate:category-spec",
    "validate:packages",
    "validate:raycast-feed",
    "validate:d1-jobs",
    "test:mcp",
    "test",
    "type-check",
    "build",
  ]) {
    if (!scriptNames?.[scriptName]) {
      failures.push(
        `package.json is missing TASKS.md gate script: ${scriptName}`,
      );
    }
    if (!tasks.includes(`pnpm ${scriptName}`)) {
      failures.push(`TASKS.md is missing gate command: pnpm ${scriptName}`);
    }
  }
}

const scriptNames = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"),
).scripts;
for (const scriptName of [
  "validate:clean",
  "validate:content:strict",
  "validate:category-spec",
  "validate:packages",
  "validate:raycast-feed",
  "validate:d1-jobs",
  "test:mcp",
  "test",
  "type-check",
  "build",
  "validate:tasks",
]) {
  if (!scriptNames?.[scriptName]) {
    failures.push(
      `package.json is missing validation gate script: ${scriptName}`,
    );
  }
}

const openApiSchema = fs.existsSync(
  path.join(repoRoot, "cloudflare/api-schema-heyclaude-openapi.yaml"),
)
  ? fs.readFileSync(
      path.join(repoRoot, "cloudflare/api-schema-heyclaude-openapi.yaml"),
      "utf8",
    )
  : "";
for (const route of [
  "/api/registry/manifest:",
  "/api/registry/categories:",
  "/api/registry/search:",
  "/api/registry/diff:",
  "/api/registry/entries/{category}/{slug}:",
  "/api/registry/entries/{category}/{slug}/llms:",
  "/api/registry/entries/{category}/{slug}/install:",
  "/api/registry/entries/{category}/{slug}/activity:",
  "/api/registry/activity:",
  "/api/submissions/preflight:",
  "/api/listing-leads:",
  "/api/jobs/{slug}:",
  "/api/admin/listing-leads:",
  "/api/admin/jobs:",
  "/api/admin/jobs/health:",
]) {
  if (!openApiSchema.includes(route)) {
    failures.push(`OpenAPI schema is missing ${route.replace(/:$/, "")}`);
  }
}

const wranglerConfig = fs.existsSync(
  path.join(repoRoot, "apps/web/wrangler.jsonc"),
)
  ? fs.readFileSync(path.join(repoRoot, "apps/web/wrangler.jsonc"), "utf8")
  : "";
if (!wranglerConfig.includes('"binding": "SITE_DB"')) {
  failures.push("Wrangler config is missing SITE_DB binding");
}
if (wranglerConfig.includes("VOTES_DB")) {
  failures.push("Wrangler config still references VOTES_DB");
}

const deploymentDocs = fs.existsSync(
  path.join(repoRoot, "apps/web/DEPLOYMENT.md"),
)
  ? fs.readFileSync(path.join(repoRoot, "apps/web/DEPLOYMENT.md"), "utf8")
  : "";
const migrationsDir = path.join(repoRoot, "apps/web/migrations");
if (fs.existsSync(migrationsDir)) {
  for (const migration of fs
    .readdirSync(migrationsDir)
    .filter((fileName) => fileName.endsWith(".sql"))) {
    if (!deploymentDocs.includes(migration)) {
      failures.push(`Deployment docs do not mention migration: ${migration}`);
    }
  }
}

if (failures.length) {
  console.error("Codebase cleanup validation failed:");
  for (const failure of failures.slice(0, 100)) console.error(`- ${failure}`);
  if (failures.length > 100)
    console.error(`...and ${failures.length - 100} more failures`);
  process.exit(1);
}

console.log("Codebase cleanup validation passed.");
