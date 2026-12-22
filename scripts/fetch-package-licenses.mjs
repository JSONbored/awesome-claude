#!/usr/bin/env node
// Writes the package licenses file for a deploy build:
//
//   node scripts/fetch-package-licenses.mjs <output.json>
//
// It asks npm and PyPI for the license of every package an MCP entry runs from.
// Both are public, so it needs no token. Licenses are optional: a package that
// cannot be read, or not within the deadline, is left out, any other failure
// prints a warning, and the exit code is 0 so the build goes on without them.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";

import { entryPackages } from "./lib/entry-packages.mjs";
import {
  githubRepoOf,
  npmLicense,
  pypiLicense,
} from "./lib/package-licenses.mjs";

const CONTENT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../content/mcp",
);

// All reads together take about four seconds. A registry that hangs must not
// hold up a deploy.
const deadline = AbortSignal.timeout(90_000);

async function read(url) {
  for (let attempt = 1; ; attempt++) {
    deadline.throwIfAborted();
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "heyclau.de-package-licenses" },
        signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 3 || deadline.aborted) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

async function lookUp(key) {
  const colon = key.indexOf(":");
  const name = key.slice(colon + 1);
  if (key.startsWith("npm:")) {
    const manifest = await read(
      `https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`,
    );
    return (
      manifest && {
        license: npmLicense(manifest),
        repo: githubRepoOf(manifest.repository?.url ?? manifest.repository),
      }
    );
  }
  const info = (await read(`https://pypi.org/pypi/${name}/json`))?.info;
  const links = [...Object.values(info?.project_urls ?? {}), info?.home_page];
  return (
    info && {
      license: pypiLicense(info),
      repo: links.map(githubRepoOf).find(Boolean),
    }
  );
}

async function main() {
  const output = process.argv[2];
  if (!output) {
    console.error("Usage: fetch-package-licenses.mjs <output.json>");
    process.exitCode = 2;
    return;
  }
  const keys = new Set(
    fs
      .readdirSync(CONTENT)
      .filter((file) => file.endsWith(".mdx"))
      .flatMap((file) => {
        const source = fs.readFileSync(path.join(CONTENT, file), "utf8");
        const { data } = parseSafeFrontmatter(source);
        return entryPackages({ ...data, category: "mcp" });
      }),
  );
  const packages = {};
  const failed = [];
  const queue = [...keys].sort();
  const worker = async () => {
    for (let key = queue.shift(); key; key = queue.shift()) {
      try {
        const found = await lookUp(key);
        if (found?.license) packages[key] = found;
      } catch {
        failed.push(key);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  fs.writeFileSync(
    output,
    `${JSON.stringify({ schemaVersion: 1, packages })}\n`,
  );
  console.log(
    `Wrote licenses for ${Object.keys(packages).length} of ${keys.size} packages to ${output}`,
  );
  if (failed.length)
    console.log(`::warning::No license read for ${failed.join(", ")}`);
}

await main().catch((error) => {
  console.log(`::warning::Package licenses skipped: ${error?.message}`);
});
