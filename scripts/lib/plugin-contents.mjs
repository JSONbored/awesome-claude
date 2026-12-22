// What a Claude Code plugin has in it, read from its source, and the section on
// its page that says so. Layout and manifest:
// https://code.claude.com/docs/en/plugins-reference
import path from "node:path";

// Marketplaces that Claude Code knows by name, without their repository.
const KNOWN_MARKETPLACES = {
  "claude-plugins-official": "anthropics/claude-plugins-official",
};

const REPO = /^[\w.-]+\/[\w.-]+$/;
const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : [value]);
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
/** A path of a manifest without its leading "./" and trailing "/". */
const clean = (value) => value.replace(/^\.\/?/, "").replace(/\/$/, "");

/** The plugin that an install command names, and the repository of its marketplace. */
export function pluginOf(installCommand) {
  const command = String(installCommand ?? "");
  const [, name, known] =
    /\bplugin install ([\w.-]+)(?:@([\w.-]+))?/.exec(command) ?? [];
  const marketplace =
    /\s--marketplace ([\w.-]+\/[\w.-]+)/.exec(command)?.[1] ??
    /\bplugin marketplace add ([\w.-]+\/[\w.-]+)/.exec(command)?.[1] ??
    KNOWN_MARKETPLACES[known];
  return name && marketplace ? { name, marketplace } : null;
}

/** Where the files of a plugin are, from its entry in the marketplace. */
export function sourceOf({ source }, marketplace) {
  if (typeof source === "string")
    return { repo: marketplace, folder: clean(source), ref: "HEAD" };
  const repo =
    source?.repo ??
    /^(?:https:\/\/github\.com\/|git@github\.com:)(.+?)(?:\.git)?$/.exec(
      source?.url ?? "",
    )?.[1];
  if (!repo || !REPO.test(repo)) return null;
  return {
    repo,
    folder: clean(source.path ?? ""),
    ref: source.sha ?? source.ref ?? "HEAD",
  };
}

/**
 * The parts of a plugin. `github` reads the paths of a repository with
 * `tree(repo, ref)` and a file with `file(repo, ref, path)`, or null.
 */
export async function readPlugin({ name, marketplace }, github) {
  const market = parse(
    await github.file(marketplace, "HEAD", ".claude-plugin/marketplace.json"),
  );
  const entry = market?.plugins?.find((plugin) => plugin.name === name);
  if (!entry) throw new Error(`${marketplace} has no plugin ${name}`);
  const source = sourceOf(entry, marketplace);
  if (!source) throw new Error(`${name} has a source that is not on GitHub`);
  const { repo, folder, ref } = source;
  const files = (await github.tree(repo, ref)).flatMap((file) =>
    !folder
      ? [file]
      : file.startsWith(`${folder}/`)
        ? [file.slice(folder.length + 1)]
        : [],
  );
  if (!files.length) throw new Error(`${name} has no files in ${repo}`);
  const read = async (file) =>
    files.includes(file)
      ? parse(await github.file(repo, ref, path.posix.join(folder, file)))
      : null;
  const manifest = {
    ...entry,
    ...((await read(".claude-plugin/plugin.json")) ?? {}),
  };
  // A field of the manifest holds the object itself, a file with it, or nothing.
  const object = async (field, file) => {
    const value = manifest[field];
    if (isRecord(value)) return value;
    return (await read(typeof value === "string" ? clean(value) : file)) ?? {};
  };
  const folders = (field, fallback) => {
    const named = list(manifest[field] ?? []).filter(
      (value) => typeof value === "string",
    );
    return named.length ? named.map(clean) : [fallback];
  };
  const markdown = (field) =>
    folders(field, field).flatMap((place) =>
      place.endsWith(".md")
        ? [place]
        : files.filter(
            (file) =>
              file.startsWith(`${place}/`) && /(?<!README)\.md$/i.test(file),
          ),
    );
  // The default folder is read too when the manifest names more folders.
  const skills = [...new Set(["skills", ...folders("skills", "skills")])]
    .flatMap((place) =>
      files.filter(
        (file) =>
          (!place || file.startsWith(`${place}/`)) &&
          /(?:^|\/)SKILL\.md$/.test(file),
      ),
    )
    .map((file) => path.posix.basename(path.posix.dirname(file)));
  const hooks = await object("hooks", "hooks/hooks.json");
  const mcp = await object("mcpServers", ".mcp.json");
  const lsp = await object("lspServers", ".lsp.json");
  const names = (values) =>
    [...new Set(values)].filter((value) => /^[\w.:-]+$/.test(value)).sort();
  const base = (file) => path.posix.basename(file, ".md");
  const command = ({ url, command, args = [] }) =>
    String(url ?? [command, ...list(args)].join(" "))
      .replace(/\$\{?CLAUDE_PLUGIN_ROOT\}?/g, "<plugin>")
      .replace(/[`\r\n]/g, "")
      .replace(/^(.{200}).+$/, "$1…");
  const servers = (value) =>
    Object.values(value.mcpServers ?? value)
      .filter((server) => isRecord(server) && (server.url || server.command))
      .map(command);
  return {
    repo,
    folder,
    skills: names(skills),
    commands: names(markdown("commands").map(base)),
    agents: names(markdown("agents").map(base)),
    hooks: names(Object.keys(hooks.hooks ?? hooks)).filter((event) =>
      /^[A-Z]\w+$/.test(event),
    ),
    mcpServers: servers(mcp),
    languageServers: servers(lsp),
  };
}

const MAX_NAMES = 30;
const names = (values) =>
  values
    .slice(0, MAX_NAMES)
    .map((value) => `\`${value}\``)
    .join(", ") +
  (values.length > MAX_NAMES ? ` and ${values.length - MAX_NAMES} more` : "");

/** The list on the page. It has no version, so it changes only with the parts. */
export function contentsList(contents) {
  const parts = [
    ["Skills", contents.skills],
    ["Commands", contents.commands],
    ["Agents", contents.agents],
    ["Hooks", contents.hooks],
    ["MCP servers", contents.mcpServers],
    ["Language servers", contents.languageServers],
  ];
  return parts
    .filter(([, values]) => values.length)
    .map(([label, values]) => {
      const count = values.length > 1 ? ` (${values.length})` : "";
      return `- **${label}${count}:** ${names(values)}`;
    })
    .join("\n");
}

const HEADING = "## What is in it";

/** The page with the list of the parts, and the date on which they changed. */
export function withContents(page, contents, date) {
  const found = contentsList(contents);
  if (!found) throw new Error("the plugin has no parts");
  const start = page.indexOf(`\n${HEADING}\n`);
  if (start < 0) throw new Error(`the page has no "${HEADING}"`);
  const from = start + HEADING.length + 2;
  const next = page.slice(from).search(/^## /m);
  const end = next < 0 ? page.length : from + next;
  if (page.slice(from, end).includes(`\n${found}\n`)) return page;
  const source = `https://github.com/${contents.repo}${contents.folder ? `/tree/HEAD/${contents.folder}` : ""}`;
  return `${page.slice(0, from)}
${found}

Read from [its source](${source}) on ${date}.

${page.slice(end)}`;
}
