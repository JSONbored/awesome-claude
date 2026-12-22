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
const clean = (value) => value.replace(/^\.(?:\/|$)/, "").replace(/\/$/, "");
/** The files in a folder, with their paths from there. */
const under = (files, folder) =>
  folder
    ? files.flatMap((file) =>
        file.startsWith(`${folder}/`) ? [file.slice(folder.length + 1)] : [],
      )
    : files;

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
  const inside = typeof source === "string";
  const repo = inside
    ? marketplace
    : (source?.repo ??
      /^(?:https:\/\/github\.com\/|git@github\.com:)(.+?)(?:\.git)?$/.exec(
        source?.url ?? "",
      )?.[1]);
  const folder = clean((inside ? source : source?.path) ?? "");
  // The page links the folder, so a name with other characters does not pass.
  if (!repo || !REPO.test(repo) || !/^[\w./-]*$/.test(folder)) return null;
  return {
    repo,
    folder,
    ref: inside ? "HEAD" : (source.sha ?? source.ref ?? "HEAD"),
  };
}

// The version in a command: name@1.2.3, a commit hash, or name==1.2.3.
const VERSION =
  /(?<=[^\s@])(?:@v?\d[\w.+-]*|@[\da-f]{7,40}|==[\w.+-]+)(?=[\s#]|$)/g;

/**
 * The parts of a plugin. `github` reads the paths of the files in a repository
 * with `tree(repo, ref)`, and one of them with `file(repo, ref, path)`, or null.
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
  const files = under(await github.tree(repo, ref), folder);
  if (!files.length) throw new Error(`${name} has no files in ${repo}`);
  const read = async (file) =>
    files.includes(file)
      ? parse(await github.file(repo, ref, path.posix.join(folder, file)))
      : null;

  // Next to a plugin.json, the entry only adds skills, commands, agents and hooks.
  const own = await read(".claude-plugin/plugin.json");
  const manifest = own ?? entry;
  const added = own ? entry : {};
  const paths = (value) =>
    list(value ?? [])
      .filter((item) => typeof item === "string")
      .map(clean);

  // A manifest that names places replaces the usual folder, but for skills it
  // adds to it. A plugin that is the whole marketplace has only the skills that
  // its entry names.
  const places = (field) => [
    ...(field === "skills" || manifest[field] === undefined ? [field] : []),
    ...paths(manifest[field]),
    ...paths(added[field]),
  ];
  const wholeMarketplace = typeof entry.source === "string" && !folder;
  const skills = new Set(
    wholeMarketplace && entry.skills ? paths(entry.skills) : places("skills"),
  );
  const skillsAt = (place) => {
    const inside = under(files, place);
    return inside.includes("SKILL.md")
      ? [path.posix.basename(place) || name]
      : inside.flatMap((file) => /^([^/]+)\/SKILL\.md$/.exec(file)?.[1] ?? []);
  };
  const named = (field, ending) =>
    isRecord(manifest[field])
      ? Object.keys(manifest[field])
      : places(field)
          .flatMap((place) =>
            files.includes(place)
              ? [path.posix.basename(place)]
              : under(files, place),
          )
          .filter((file) => file.endsWith(ending) && file !== "README.md")
          .map((file) => file.slice(0, -ending.length).replaceAll("/", ":"));

  // Of these the usual file counts too, and each file or object that is named.
  const configs = async (field, file) => {
    const all = [file, ...list(manifest[field] ?? [])].map((item) =>
      isRecord(item)
        ? item
        : /\.(?:mcpb|dxt)$/.test(item)
          ? { [item]: { url: item } }
          : read(clean(item)),
    );
    return (await Promise.all(all)).filter(isRecord);
  };
  const servers = async (field, file) =>
    Object.values(
      Object.assign(
        {},
        ...(await configs(field, file)).map(
          (config) => config.mcpServers ?? config,
        ),
      ),
    )
      .filter((server) => isRecord(server) && (server.url || server.command))
      .map(({ url, command, args = [] }) =>
        String(url ?? [command, ...list(args)].join(" "))
          .replace(/\$\{?CLAUDE_PLUGIN_ROOT\}?/g, "<plugin>")
          .replace(VERSION, "")
          .replace(/[`\r\n]/g, "")
          .replace(/^(.{200}).+$/, "$1…"),
      );
  const hooks = [
    ...(await configs("hooks", "hooks/hooks.json")),
    ...(isRecord(added.hooks) ? [added.hooks] : []),
  ];
  const monitors =
    manifest.experimental?.monitors ??
    manifest.monitors ??
    "monitors/monitors.json";
  const names = (values) =>
    [...new Set(values)]
      .filter((value) => /^[\w.:/-]+$/.test(value ?? ""))
      .sort();
  return {
    repo,
    folder,
    skills: names([...skills].flatMap(skillsAt)),
    commands: names(named("commands", ".md")),
    agents: names(named("agents", ".md")),
    workflows: names(named("workflows", ".js")),
    hooks: names(
      hooks.flatMap((config) => Object.keys(config.hooks ?? config)),
    ).filter((event) => /^[A-Z]\w+$/.test(event)),
    mods: names(hooks.flatMap(({ modules }) => paths(modules))),
    monitors: names(
      list(
        (typeof monitors === "string"
          ? await read(clean(monitors))
          : monitors) ?? [],
      ).map((monitor) => monitor?.name),
    ),
    programs: names(under(files, "bin").filter((file) => !file.includes("/"))),
    mcpServers: await servers("mcpServers", ".mcp.json"),
    languageServers: await servers("lspServers", ".lsp.json"),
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
    ["Workflows", contents.workflows],
    ["Hooks", contents.hooks],
    ["Code that runs inside Claude Code", contents.mods],
    ["Background monitors", contents.monitors],
    ["Programs", contents.programs],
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
  if (page.startsWith(`\n${found}\n\n`, from)) return page;
  const source = `https://github.com/${contents.repo}${contents.folder ? `/tree/HEAD/${contents.folder}` : ""}`;
  return `${page.slice(0, from)}
${found}

Read from [its source](${source}) on ${date}.

${page.slice(end)}`;
}
