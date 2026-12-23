import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { checkSkillInstalls } from "./skill-install-check.mjs";

const [clientDir] = process.argv.slice(2);
if (!clientDir) throw new Error("Usage: node scripts/check-release-pages.mjs <client-dir>");

const pages = [
  { path: "/", file: "index.html", keepRegistryDeferred: true },
  { path: "/mcp", file: "mcp.html", keepRegistryDeferred: true },
  { path: "/jobs", file: "jobs.html", keepRegistryDeferred: true },
  { path: "/jobs/post", file: "jobs/post.html", field: "applyUrl" },
  { path: "/sponsor", file: "sponsor.html", field: "website", keepRegistryDeferred: true },
  {
    path: "/tools/submit",
    file: "tools/submit.html",
    field: "toolName",
    keepRegistryDeferred: true,
  },
  { path: "/claim", file: "claim.html", keepRegistryDeferred: true },
  { path: "/brief", file: "brief.html", keepRegistryDeferred: true },
  { path: "/changelog", file: "changelog.html" },
  { path: "/validators/mcp-config", file: "validators/mcp-config.html", input: 'id="mcp-json"' },
  {
    path: "/validators/skill-package",
    file: "validators/skill-package.html",
    input: 'id="skill-folder"',
  },
  {
    path: "/entry/mcp/filesystem-mcp-server",
    file: "entry/mcp/filesystem-mcp-server.html",
    keepRegistryDeferred: true,
  },
  {
    path: "/entry/mcp/oxylabs-mcp-server",
    file: "entry/mcp/oxylabs-mcp-server.html",
    keepRegistryDeferred: true,
  },
  {
    path: "/entry/skills/scorm-packager",
    file: "entry/skills/scorm-packager.html",
    keepRegistryDeferred: true,
  },
];
// Text that only the Worker's code has: from the check of a webhook and from the YAML parser. Both
// came with every page before the browser got its own version of the API's routes.
const WORKER_ONLY = ["x-hub-signature-256", "YAMLException"];
const compressedSize = new Map();

async function initialScriptBytes(assets) {
  let total = 0;
  for (const asset of assets) {
    if (!compressedSize.has(asset)) {
      const code = await readFile(join(clientDir, asset));
      const found = WORKER_ONLY.find((text) => code.includes(text));
      if (found) throw new Error(`${asset} has code that only the Worker needs (${found})`);
      compressedSize.set(asset, gzipSync(code).length);
    }
    total += compressedSize.get(asset);
  }
  return total;
}

for (const page of pages) {
  const html = await readFile(join(clientDir, page.file), "utf8");
  // Our addresses are shown only after a visitor asks, never in the served page.
  if (/[\w.+-]+@heyclau\.de/i.test(html)) {
    throw new Error(`${page.path} must not print a HeyClaude email address into the page source`);
  }
  const canonicalLinks = html.match(/<link\b[^>]*\brel="canonical"[^>]*>/g) ?? [];
  const canonical = `href="https://heyclau.de${page.path}"`;
  if (canonicalLinks.length !== 1 || !canonicalLinks[0].includes(canonical)) {
    throw new Error(`${page.path} must have one matching canonical link`);
  }
  if ([...html.matchAll(/<h1(?:\s|>)/gi)].length !== 1) {
    throw new Error(`${page.path} must render one top-level heading`);
  }
  const input = page.field ? `name="${page.field}"` : page.input;
  if (input && (!html.includes("<form") || !html.includes(input))) {
    throw new Error(`${page.path} is missing the expected form input ${input}`);
  }
  const initialAssets = new Set(
    [...html.matchAll(/(?:src|href)="\/(assets\/[^"\s]+\.js)"/g)].map((match) => match[1]),
  );
  if (!initialAssets.size) throw new Error(`${page.path} is missing its scripts`);
  if (
    page.keepRegistryDeferred &&
    [...initialAssets].some((asset) => asset.startsWith("assets/entries-"))
  ) {
    throw new Error(`${page.path} preloads the complete registry`);
  }
  console.log(
    `${page.path} · ${await initialScriptBytes(initialAssets)} gzip bytes of initial JavaScript`,
  );
}

const categoryHub = JSON.parse(
  await readFile(join(clientDir, "data/category-hubs/mcp.json"), "utf8"),
);
if (categoryHub.top?.length !== 24 || categoryHub.itemList?.numberOfItems !== categoryHub.total) {
  throw new Error(
    "The MCP category navigation snapshot is missing ranked entries or structured data",
  );
}
if (!(await stat(join(clientDir, "data/claim-index.json"))).size) {
  throw new Error("The claim form listing index is empty");
}
console.log(`${await checkSkillInstalls(clientDir)} skill pages install from their own address`);
