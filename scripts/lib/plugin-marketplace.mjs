// Pure logic behind scripts/build-plugin-marketplace.mjs: which entries become
// Claude Code plugins and what files each plugin holds. The CLI reads content
// and writes the files; nothing here touches the disk.
//
// Layout and field rules follow the Claude Code plugin docs:
// https://code.claude.com/docs/en/plugin-marketplaces
// https://code.claude.com/docs/en/plugins-reference

import crypto from "node:crypto";

import { parseSafeFrontmatter } from "../../packages/registry/src/frontmatter-lib.js";
import {
  buildCommandFile,
  buildSubagentFile,
  commandFilePath,
} from "../../packages/registry/src/presentation-lib.js";
import { skillPackageProblems, zipFiles } from "./skill-packages.mjs";

export const MARKETPLACE_NAME = "heyclaude";
/** What a reader adds as the marketplace: the directory's own repository. */
export const MARKETPLACE_SOURCE = "JSONbored/awesome-claude";
const SITE_URL = "https://heyclau.de";
// The open plugin format: https://agent-plugins.org
const AGENT_PLUGIN_SCHEMA =
  "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";

// Only prompt files are packaged. A hook, statusline or MCP entry runs code on
// the reader's machine, and packaging that is a separate review decision. Each
// builder returns the plugin's files, or none when the entry has no prompt file.
const BUILDERS = {
  agents: (entry) => {
    const content = buildSubagentFile(entry);
    return content ? [{ path: `agents/${entry.slug}.md`, content }] : [];
  },
  commands: (entry) => {
    const content = buildCommandFile(entry);
    const name = commandFilePath(entry).split("/").pop();
    return content && name ? [{ path: `commands/${name}`, content }] : [];
  },
  // `skillFiles` is what the skill's page installs. A skill that ships another
  // kind of file, such as a script, is left out, as a hook is.
  skills: (entry) => {
    const files = entry.skillFiles ?? [];
    return files.every((file) => file.path.endsWith(".md"))
      ? files.map((file) => ({
          path: `skills/${entry.slug}/${file.path}`,
          content: String(file.data),
        }))
      : [];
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
 * True for an entry the marketplace may package: a first-party prompt entry
 * that nobody else submitted. Community entries stay links to their own source. Whether an entry yields a
 * file at all is the builder's call (`installable` on an agent only says it
 * has no install command).
 */
export function isPackagable(entry, firstPartyAuthors) {
  return (
    Object.hasOwn(BUILDERS, entry?.category) &&
    [entry.author, entry.submittedBy || entry.author].every((name) =>
      firstPartyAuthors.includes(oneLine(name)),
    )
  );
}

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const entryPage = (entry) =>
  `${SITE_URL}/entry/${entry.category}/${entry.slug}`;

/**
 * Give each entry that a marketplace `list` offers as a plugin that plugin's
 * name, which its page shows.
 */
export function addPluginNames(entries, list) {
  const names = new Map(
    list.plugins.map((plugin) => [plugin.homepage, plugin.name]),
  );
  for (const entry of entries) {
    const pluginName = names.get(entryPage(entry));
    if (pluginName) entry.pluginName = pluginName;
  }
}

// An update replaces an installed plugin only when its version string differs,
// so the version follows the files.
function contentVersion(files, version = "1.0.0") {
  const hash = crypto.createHash("sha256");
  for (const { path, content } of files)
    hash.update(`${path}\0`).update(content).update("\0");
  return `${version}-r${hash.digest("hex").slice(0, 12)}`;
}

/**
 * One plugin: its marketplace entry and the files under its directory.
 * Returns null when the entry yields no native file.
 */
export function buildPlugin(entry) {
  const name = pluginName(entry.category, entry.slug);
  const files = (BUILDERS[entry.category]?.(entry) ?? []).map((file) => ({
    path: file.path,
    content: file.content.endsWith("\n") ? file.content : `${file.content}\n`,
  }));
  if (!name || !files.length) return null;
  const description = oneLine(entry.cardDescription || entry.description);
  const homepage = entryPage(entry);
  const shared = {
    name,
    version: contentVersion(files),
    description,
    author: { name: "HeyClaude", url: SITE_URL },
    homepage,
    keywords: (Array.isArray(entry.tags) ? entry.tags : [])
      .map(oneLine)
      .filter(Boolean)
      .slice(0, 8),
  };
  const manifest = {
    ...shared,
    displayName: oneLine(entry.title).replace(/\s+-\s+[A-Z][a-z]+s?$/, ""),
  };
  return {
    name,
    category: entry.category,
    description,
    homepage,
    files: [
      { path: ".claude-plugin/plugin.json", content: json(manifest) },
      // A skill is also a plugin for Codex, Cursor, VS Code and the other
      // clients of the open format, which has no agents or commands.
      ...(entry.category === "skills"
        ? [
            {
              path: "plugin.json",
              content: json({ $schema: AGENT_PLUGIN_SCHEMA, ...shared }),
            },
          ]
        : []),
      ...files,
    ],
  };
}

/**
 * A plugin that is a folder of this repository, from its `{ path, data }`
 * files. They ship as they are, only with a version that follows them.
 */
export function buildFolderPlugin(folder) {
  const files = folder.map(({ path, data }) => ({ path, content: data }));
  const manifests = [".claude-plugin/plugin.json", "plugin.json"];
  const read = ({ content }) => JSON.parse(String(content));
  const manifest = read(files.find((file) => file.path === manifests[0]));
  const version = contentVersion(files, manifest.version);
  return {
    name: manifest.name,
    category: "plugins",
    description: manifest.description,
    homepage: manifest.homepage,
    files: files.map((file) =>
      manifests.includes(file.path)
        ? { path: file.path, content: json({ ...read(file), version }) }
        : file,
    ),
  };
}

/** A plugin as a ZIP with one folder, for the apps that take a file. */
export function pluginZip({ name, files }) {
  return zipFiles(
    files.map(({ path, content }) => ({
      path: `${name}/${path}`,
      data: Buffer.from(content),
    })),
  );
}

/**
 * The whole marketplace: `folderPlugins` first, then a plugin for each entry,
 * sorted by name. A second one with a name already taken is left out and
 * reported. `files` is what the marketplace branch holds: its
 * `marketplace.json` and every plugin's files, as `{ path, content }`. `list`
 * is the `marketplace.json` of the main branch, which fetches the same plugins
 * from there. Adding this repository reads that one, in Claude Code, Codex and
 * the Claude app.
 */
export function buildMarketplace(
  entries,
  { firstPartyAuthors, folderPlugins = [] },
) {
  const plugins = new Map(folderPlugins.map((plugin) => [plugin.name, plugin]));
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
  const sorted = [
    ...folderPlugins,
    ...[...plugins.values()]
      .filter((plugin) => !folderPlugins.includes(plugin))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const marketplace = (sourceOf) =>
    json({
      name: MARKETPLACE_NAME,
      description:
        "The HeyClaude plugin, and skills, agents and commands from the HeyClaude directory as plugins of their own.",
      owner: { name: "HeyClaude", url: SITE_URL },
      plugins: sorted.map(({ name, description, homepage }) => ({
        name,
        source: sourceOf(`plugins/${name}`),
        description,
        homepage,
      })),
    });
  return {
    plugins: sorted.map((plugin) => plugin.name),
    skipped,
    list: marketplace((path) => ({
      source: "git-subdir",
      url: `https://github.com/${MARKETPLACE_SOURCE}.git`,
      path,
      ref: "marketplace",
    })),
    files: [
      {
        path: ".claude-plugin/marketplace.json",
        content: marketplace((path) => `./${path}`),
      },
      { path: "README.md", content: marketplaceReadme(sorted) },
      ...sorted.flatMap((plugin) =>
        plugin.files.map((file) => ({
          path: `plugins/${plugin.name}/${file.path}`,
          content: file.content,
        })),
      ),
    ],
  };
}

/** The README at the root of the published marketplace. */
export function marketplaceReadme(plugins) {
  const section = (title, category) => {
    const rows = plugins
      .filter((plugin) => plugin.category === category)
      .map(
        ({ name, description }) =>
          `| \`${name}\` | ${description.replaceAll("|", "\\|")} |`,
      );
    return rows.length
      ? [
          `## ${title} (${rows.length})`,
          "",
          "| Name | Description |",
          "| --- | --- |",
          ...rows,
          "",
        ]
      : [];
  };
  return [
    "# HeyClaude plugin marketplace",
    "",
    `**\`${MARKETPLACE_NAME}\`** brings the [HeyClaude directory](${SITE_URL}) into your agent. It finds tools for your task, sets them up with your approval, and checks the setup you already have. [Read what it does](plugins/${MARKETPLACE_NAME}/README.md).`,
    "",
    "The other plugins are one skill, agent or command each. They hold Markdown files only: no hooks, servers or scripts.",
    "",
    "This branch is generated. Do not edit it. On `main`, change `integrations/plugin/` or the entry under `content/`.",
    "",
    "## Install",
    "",
    "In Claude Code:",
    "",
    "```",
    `/plugin install <name> --marketplace ${MARKETPLACE_SOURCE}`,
    "```",
    "",
    "That needs version 2.1.275 or later. To browse them all in `/plugin`, add the marketplace first:",
    "",
    "```",
    `/plugin marketplace add ${MARKETPLACE_SOURCE}`,
    "```",
    "",
    "In Codex:",
    "",
    "```",
    `codex plugin marketplace add ${MARKETPLACE_SOURCE}`,
    `codex plugin add <name>@${MARKETPLACE_NAME}`,
    "```",
    "",
    "The skills also follow the [open plugin format](https://agent-plugins.org) for other agents that load it.",
    "",
    ...section("Skills", "skills"),
    ...section("Agents", "agents"),
    ...section("Commands", "commands"),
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
    const components = [...byPath.keys()].filter((filePath) =>
      Object.keys(BUILDERS).some((kind) =>
        filePath.startsWith(`${root}${kind}/`),
      ),
    );
    if (components.length === 0)
      problems.push(`${name}: no skill, agent or command file`);
  }
  for (const [filePath, content] of byPath) {
    const owner = /^plugins\/([^/]+)\//.exec(filePath)?.[1];
    const slug = /^plugins\/[^/]+\/skills\/([^/]+)\/SKILL\.md$/.exec(
      filePath,
    )?.[1];
    if (slug) {
      const files = [{ path: "SKILL.md", data: Buffer.from(content) }];
      for (const problem of skillPackageProblems({ slug, files }))
        problems.push(`${filePath}: ${problem}`);
    }
    if (filePath.endsWith(".md")) {
      // Claude Code runs a `!` line itself, before the model reads the file.
      if (/(?<=^|\s)!`|```!/m.test(content))
        problems.push(`${filePath}: runs a command by itself`);
      if (parseSafeFrontmatter(content).data.hooks !== undefined)
        problems.push(`${filePath}: declares hooks`);
    }
    if (owner && !seen.has(owner))
      problems.push(`${filePath}: belongs to no listed plugin`);
  }
  return problems;
}
