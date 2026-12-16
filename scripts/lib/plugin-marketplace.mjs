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
      ...sorted.flatMap((plugin) =>
        plugin.files.map((file) => ({
          path: `plugins/${plugin.name}/${file.path}`,
          content: file.content,
        })),
      ),
    ],
  };
}
