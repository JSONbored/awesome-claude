#!/usr/bin/env node
// Reads what each listed plugin has in it, and updates the list on its page:
// refresh-plugin-contents.mjs [slug…]. It reads public files only, runs nothing
// from them and needs no packages. GITHUB_TOKEN raises GitHub's limit of requests.
// It ends with an error when it could not read a plugin, after all the others.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pluginOf, readPlugin, withContents } from "./lib/plugin-contents.mjs";

const folder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../content/plugins",
);
const token = process.env.GITHUB_TOKEN ?? "";

async function get(url, headers = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) return response;
    if (response.status === 404) return null;
    if (response.status < 500 || attempt === 3)
      throw new Error(`${new URL(url).host} answered ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
}

const cache = new Map();
const once = (key, read) => {
  if (!cache.has(key)) cache.set(key, read());
  return cache.get(key);
};
const github = {
  tree: (repo, ref) =>
    once(`${repo}@${ref}`, async () => {
      const response = await get(
        `https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`,
        token ? { authorization: `Bearer ${token}` } : {},
      );
      const { tree = [], truncated } = (await response?.json()) ?? {};
      if (truncated) throw new Error(`${repo} has too many files to list`);
      return tree.flatMap(({ type, path }) => (type === "blob" ? [path] : []));
    }),
  file: (repo, ref, file) =>
    once(`${repo}@${ref}:${file}`, async () => {
      const response = await get(
        `https://raw.githubusercontent.com/${repo}/${ref}/${file.split("/").map(encodeURIComponent).join("/")}`,
      );
      return response ? response.text() : null;
    }),
};

// The install command in the frontmatter, on one line or in a block.
const INSTALL_COMMAND = /^installCommand:\s*(?:[>|]-?\s*\n\s+)?"?(.+?)"?\s*$/m;

const wanted = process.argv.slice(2);
const date = new Date().toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const failed = [];
for (const name of fs.readdirSync(folder).sort()) {
  const slug = path.basename(name, ".mdx");
  if (!name.endsWith(".mdx") || (wanted.length && !wanted.includes(slug)))
    continue;
  const file = path.join(folder, name);
  const page = fs.readFileSync(file, "utf8");
  try {
    const plugin = pluginOf(INSTALL_COMMAND.exec(page)?.[1]);
    if (!plugin) throw new Error("its command names no marketplace on GitHub");
    const updated = withContents(page, await readPlugin(plugin, github), date);
    if (updated === page) continue;
    fs.writeFileSync(file, updated);
    console.log(`${slug}: updated`);
  } catch (error) {
    failed.push(slug);
    console.log(`${slug}: ${error.message}`);
  }
}
if (failed.length) {
  console.log(`Could not read ${failed.join(", ")}.`);
  process.exitCode = 1;
} else console.log("All were read.");
