#!/usr/bin/env node
// Reads what each listed plugin has in it, and updates the list on its page:
// refresh-plugin-contents.mjs [--claude] [slug…]. It reads public files only, runs
// nothing from them and needs no packages. GITHUB_TOKEN raises GitHub's limit of
// requests. It ends with an error when it could not read a plugin, after all the
// others.
//
// With --claude, an installed Claude Code installs the plugins into a config
// folder made for this run. That gives the tokens that a plugin takes in every
// session, and shows whether we found as many parts. Installing runs nothing of a
// plugin.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  differences,
  inventoryOf,
  pluginOf,
  readPlugin,
  withContents,
} from "./lib/plugin-contents.mjs";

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
      const { tree = [], truncated, url } = (await response?.json()) ?? {};
      if (truncated) throw new Error(`${repo} has too many files to list`);
      return {
        // GitHub also answers for an old name, and then gives the current one.
        repo: /\/repos\/([^/]+\/[^/]+)\//.exec(url)?.[1] ?? repo,
        paths: tree.flatMap(({ type, path }) =>
          type === "blob" ? [path] : [],
        ),
      };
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

const args = process.argv.slice(2);
const wanted = args.filter((arg) => arg !== "--claude");
const config = args.includes("--claude")
  ? fs.mkdtempSync(path.join(os.tmpdir(), "plugins-"))
  : "";

/** What Claude Code itself says about a plugin, without any of our settings. */
function askClaude({ name, marketplace }) {
  const claude = (...command) => {
    try {
      return execFileSync("claude", ["plugin", ...command], {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: config,
          CLAUDE_CONFIG_DIR: config,
        },
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 180_000,
      }).trim();
    } catch (error) {
      // With --json, the reason is in the output and not in the message.
      error.message += ` ${error.stdout ?? ""}`;
      throw error;
    }
  };
  const answer = claude(
    "install",
    name,
    "--marketplace",
    marketplace,
    "--json",
  );
  const { pluginId } = JSON.parse(answer.split("\n").at(-1));
  return inventoryOf(claude("details", pluginId));
}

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
    const contents = await readPlugin(plugin, github);
    const inventory = config ? askClaude(plugin) : undefined;
    const other = inventory && differences(contents, inventory);
    if (other) throw new Error(other);
    const updated = withContents(page, contents, date, inventory?.tokens);
    if (updated === page) continue;
    fs.writeFileSync(file, updated);
    console.log(`${slug}: updated`);
  } catch (error) {
    failed.push(slug);
    console.log(`${slug}: ${error.message}`);
  }
}
if (config) fs.rmSync(config, { recursive: true, force: true });
if (failed.length) {
  console.log(`Could not read ${failed.join(", ")}.`);
  process.exitCode = 1;
} else console.log("All were read.");
