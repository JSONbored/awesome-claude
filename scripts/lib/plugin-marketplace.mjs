// Pure logic behind scripts/build-plugin-marketplace.mjs: which entries become
// Claude Code plugins and what files each plugin holds. The CLI reads content
// and writes the files; nothing here touches the disk.
//
// Layout and field rules follow the Claude Code plugin docs:
// https://code.claude.com/docs/en/plugin-marketplaces
// https://code.claude.com/docs/en/plugins-reference

import {
  buildCommandFile,
  buildSubagentFile,
  commandFilePath,
} from "../../packages/registry/src/presentation-lib.js";

export const MARKETPLACE_NAME = "heyclaude";
const SITE_URL = "https://heyclau.de";

// Only prompt files are packaged. A hook, statusline or MCP entry runs code on
// the reader's machine, and packaging that is a separate review decision.
const BUILDERS = {
  agents: (entry) => {
    const file = buildSubagentFile(entry);
    return file ? { path: `agents/${entry.slug}.md`, content: file } : null;
  },
  commands: (entry) => {
    const file = buildCommandFile(entry);
    if (!file) return null;
    const name = commandFilePath(entry).split("/").pop();
    return name ? { path: `commands/${name}`, content: file } : null;
  },
};

// Claude Code refuses or warns about a plugin name that reads as one of
// Anthropic's own: these words anywhere in it, or a `cc-plugin` prefix.
const RESERVED_WORDS = new Set(["claude", "anthropic", "anthropics"]);

/**
 * The plugin name for an entry: its slug without the words Claude Code
 * reserves. Falls back to the category when nothing else is left.
 */
export function pluginName(category, slug) {
  const words = String(slug ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !RESERVED_WORDS.has(word));
  if (!String(slug ?? "").trim()) return "";
  const name = words.join("-").replace(/^cc-plugin-?/, "");
  return name || String(category);
}

const oneLine = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * True for an entry the marketplace may package: a first-party prompt entry.
 * Community entries stay links to their own source. Whether an entry yields a
 * file at all is the builder's call (`installable` on an agent only says it
 * has no install command).
 */
export function isPackagable(entry, firstPartyAuthors) {
  return (
    Object.hasOwn(BUILDERS, entry?.category) &&
    firstPartyAuthors.includes(oneLine(entry.author))
  );
}

/**
 * One plugin: its marketplace entry and the files under its directory.
 * Returns null when the entry yields no native file.
 */
export function buildPlugin(entry) {
  const name = pluginName(entry.category, entry.slug);
  const component = BUILDERS[entry.category]?.(entry);
  if (!name || !component) return null;
  const description = oneLine(entry.cardDescription || entry.description);
  const homepage = `${SITE_URL}/entry/${entry.category}/${entry.slug}`;
  const manifest = {
    name,
    displayName: oneLine(entry.title).replace(/\s+-\s+[A-Z][a-z]+s?$/, ""),
    description,
    version: oneLine(entry.contentUpdatedAt || entry.dateAdded) || "1",
    author: { name: "HeyClaude", url: SITE_URL },
    homepage,
    keywords: (Array.isArray(entry.tags) ? entry.tags : [])
      .map(oneLine)
      .filter(Boolean)
      .slice(0, 8),
  };
  return {
    name,
    entry: { name, source: `./plugins/${name}`, description },
    files: [
      {
        path: ".claude-plugin/plugin.json",
        content: `${JSON.stringify(manifest, null, 2)}\n`,
      },
      {
        path: component.path,
        content: component.content.endsWith("\n")
          ? component.content
          : `${component.content}\n`,
      },
    ],
  };
}

/**
 * The whole marketplace: `marketplace.json` plus every plugin's files, as
 * `{ path, content }` relative to the marketplace root. Plugins are sorted by
 * name; a second entry that maps to a name already taken is left out and
 * reported.
 */
export function buildMarketplace(entries, { firstPartyAuthors }) {
  const plugins = new Map();
  const skipped = [];
  for (const entry of entries) {
    if (!isPackagable(entry, firstPartyAuthors)) continue;
    const plugin = buildPlugin(entry);
    const key = `${entry.category}/${entry.slug}`;
    if (!plugin) skipped.push({ entry: key, reason: "no native file" });
    else if (plugins.has(plugin.name))
      skipped.push({ entry: key, reason: `name ${plugin.name} is taken` });
    else plugins.set(plugin.name, plugin);
  }
  const sorted = [...plugins.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const marketplace = {
    name: MARKETPLACE_NAME,
    description:
      "Agents and commands from the HeyClaude directory, packaged as Claude Code plugins.",
    owner: { name: "HeyClaude", url: SITE_URL },
    plugins: sorted.map((plugin) => plugin.entry),
  };
  return {
    plugins: sorted.map((plugin) => plugin.name),
    skipped,
    files: [
      {
        path: ".claude-plugin/marketplace.json",
        content: `${JSON.stringify(marketplace, null, 2)}\n`,
      },
      { path: "README.md", content: marketplaceReadme(marketplace.plugins) },
      ...sorted.flatMap((plugin) =>
        plugin.files.map((file) => ({
          path: `plugins/${plugin.name}/${file.path}`,
          content: file.content,
        })),
      ),
    ],
  };
}

/** Where the published marketplace lives: a branch of the directory's own repository. */
export const MARKETPLACE_SOURCE = "JSONbored/awesome-claude#marketplace";

/** The README at the root of the published marketplace. */
export function marketplaceReadme(pluginEntries) {
  const rows = pluginEntries.map(
    (plugin) =>
      `| \`${plugin.name}\` | ${plugin.description.replaceAll("|", "\\|")} |`,
  );
  return [
    "# HeyClaude plugin marketplace",
    "",
    `Agents and commands from the [HeyClaude directory](${SITE_URL}), packaged as Claude Code plugins. Each plugin is one prompt file; none runs code on your machine.`,
    "",
    "This branch is generated from the directory's content. Do not edit it; change the entry under `content/` on `main` instead.",
    "",
    "## Install",
    "",
    "```",
    `/plugin marketplace add ${MARKETPLACE_SOURCE}`,
    `/plugin install <name>@${MARKETPLACE_NAME}`,
    "```",
    "",
    `## Plugins (${pluginEntries.length})`,
    "",
    "| Name | Description |",
    "| --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

/**
 * Problems in a built marketplace, as messages; empty when it can be published.
 * Takes the `{ path, content }` files of a build, so the same check runs on the
 * build's result and on a directory read back from disk.
 */
export function checkMarketplaceFiles(files) {
  const byPath = new Map(files.map((file) => [file.path, file.content]));
  const parse = (filePath) => {
    try {
      return JSON.parse(byPath.get(filePath) ?? "");
    } catch {
      return null;
    }
  };
  const marketplace = parse(".claude-plugin/marketplace.json");
  if (!marketplace) return ["marketplace.json is missing or is not JSON"];
  const problems = [];
  if (marketplace.name !== MARKETPLACE_NAME)
    problems.push(`marketplace name is not ${MARKETPLACE_NAME}`);
  const plugins = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
  if (plugins.length === 0) problems.push("marketplace lists no plugins");
  const seen = new Set();
  for (const plugin of plugins) {
    const name = String(plugin?.name ?? "");
    const root = `plugins/${name}/`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      problems.push(`plugin name ${JSON.stringify(name)} is not kebab-case`);
      continue;
    }
    if (seen.has(name)) problems.push(`${name}: listed twice`);
    seen.add(name);
    if (plugin.source !== `./plugins/${name}`)
      problems.push(`${name}: source is not ./plugins/${name}`);
    const manifest = parse(`${root}.claude-plugin/plugin.json`);
    if (!manifest)
      problems.push(`${name}: plugin.json is missing or is not JSON`);
    else if (manifest.name !== name)
      problems.push(`${name}: plugin.json names ${manifest.name}`);
    const components = [...byPath.keys()].filter(
      (filePath) =>
        filePath.startsWith(`${root}agents/`) ||
        filePath.startsWith(`${root}commands/`),
    );
    if (components.length === 0)
      problems.push(`${name}: no agent or command file`);
  }
  for (const filePath of byPath.keys()) {
    const owner = /^plugins\/([^/]+)\//.exec(filePath)?.[1];
    if (owner && !seen.has(owner))
      problems.push(`${filePath}: belongs to no listed plugin`);
  }
  return problems;
}
