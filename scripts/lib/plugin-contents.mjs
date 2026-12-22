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

/**
 * Where the files of a plugin are, from its entry in the marketplace. `root` is
 * the folder for sources that are a bare name.
 */
export function sourceOf({ source }, marketplace, root = "") {
  const inside = typeof source === "string";
  const repo = inside
    ? marketplace
    : (source?.repo ??
      /^(?:https:\/\/github\.com\/|git@github\.com:)?([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(
        source?.url ?? "",
      )?.[1]);
  // Claude Code reads a path for this kind only. With another it takes the
  // whole repository, whatever the entry says.
  const inFolder = source?.source === "git-subdir" ? source.path : "";
  const folder = clean(
    inside
      ? /^[\w-]+$/.test(source)
        ? `${root}/${source}`
        : source
      : inFolder,
  );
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
 * The parts of a plugin. `github` reads a file with `file(repo, ref, path)`, or
 * null, and all paths in a repository with `tree(repo, ref)`. The tree comes with
 * the current name of the repository, because a marketplace can have an old one.
 */
export async function readPlugin({ name, marketplace }, github) {
  const market = parse(
    await github.file(marketplace, "HEAD", ".claude-plugin/marketplace.json"),
  );
  const entry = market?.plugins?.find((plugin) => plugin.name === name);
  if (!entry) throw new Error(`${marketplace} has no plugin ${name}`);
  const source = sourceOf(entry, marketplace, market.metadata?.pluginRoot);
  if (!source) throw new Error(`${name} has a source that is not on GitHub`);
  const { folder, ref } = source;
  const { repo, paths: all } = await github.tree(source.repo, ref);
  const files = under(all, folder);
  if (!files.length) throw new Error(`${name} has no files in ${source.repo}`);
  const text = (file) => github.file(repo, ref, path.posix.join(folder, file));
  const read = async (file) =>
    files.includes(file) ? parse(await text(file)) : null;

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
  const skillPlaces = new Set(
    wholeMarketplace && entry.skills ? paths(entry.skills) : places("skills"),
  );
  // A SKILL.md at the root is one too, if the plugin has no other place for them.
  if (
    files.includes("SKILL.md") &&
    !manifest.skills &&
    !entry.skills &&
    !under(files, "skills").length
  )
    skillPlaces.add("");
  const skills = [...skillPlaces].flatMap((place) => {
    const inside = under(files, place);
    const found = inside.includes("SKILL.md")
      ? ["SKILL.md"]
      : inside.filter((file) => /^[^/]+\/SKILL\.md$/.test(file));
    return found.map((file) => {
      const at = path.posix.join(place, file);
      const inFolder = path.posix.basename(path.posix.dirname(at));
      return [at, inFolder === "." ? name : inFolder];
    });
  });
  const filesOf = (field, ending, from = places(field)) =>
    from
      .flatMap((place) =>
        files.includes(place)
          ? [[place, path.posix.basename(place)]]
          : under(files, place).map((file) => [
              path.posix.join(place, file),
              file,
            ]),
      )
      .filter(([, file]) => file.endsWith(ending) && file !== "README.md")
      .map(([file, name]) => [
        file,
        name.slice(0, -ending.length).replaceAll("/", ":"),
      ]);
  const keysOf = (field) =>
    [manifest[field], added[field]].flatMap((value) =>
      isRecord(value) ? Object.keys(value) : [],
    );
  // A name in a skill or an agent replaces that of its folder or file.
  const named = (found) =>
    Promise.all(
      found.map(async ([file, name]) => {
        const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(
          (await text(file)) ?? "",
        )?.[1];
        const own = /^name:[ \t]*(["']?)(.+?)\1[ \t]*\r?$/m.exec(
          front ?? "",
        )?.[2];
        return own ? name.replace(/[^:]*$/, () => own) : name;
      }),
    );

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
      .filter((value) => /^[\w.:/ -]{1,100}$/.test(value ?? ""))
      .sort();
  // Claude Code installs the packages of the first one that it finds.
  const lockfile =
    files.includes("package.json") &&
    ["bun.lock", "npm-shrinkwrap.json", "package-lock.json"].find((file) =>
      files.includes(file),
    );
  return {
    repo,
    folder,
    skills: names(await named(skills)),
    commands: names([
      ...keysOf("commands"),
      ...filesOf("commands", ".md").map(([, name]) => name),
    ]),
    // Claude Code does not list those that a manifest names one by one.
    commandsInFolders: new Set(
      filesOf(
        "commands",
        ".md",
        places("commands").filter((place) => !files.includes(place)),
      ).map(([file]) => file),
    ).size,
    agents: names(await named(filesOf("agents", ".md"))),
    workflows: names(filesOf("workflows", ".js").map(([, name]) => name)),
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
    lockfiles: lockfile ? [lockfile] : [],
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
    ["Installs the packages in", contents.lockfiles],
  ];
  return parts
    .filter(([, values]) => values.length)
    .map(([label, values]) => {
      const count = values.length > 1 ? ` (${values.length})` : "";
      return `- **${label}${count}:** ${names(values)}`;
    })
    .join("\n");
}

/**
 * What `claude plugin details` says about an installed plugin: how many parts of
 * each kind it has, and the tokens that names and descriptions take in a session.
 */
export function inventoryOf(details) {
  const number = (line) =>
    Number(
      new RegExp(`^ *${line}`, "m").exec(details)?.[1].replaceAll(",", ""),
    );
  return {
    skills: number("Skills \\((\\d+)\\)"),
    agents: number("Agents \\((\\d+)\\)"),
    hooks: number("Hooks \\((\\d+)\\)"),
    mcpServers: number("MCP servers \\((\\d+)\\)"),
    languageServers: number("LSP servers \\((\\d+)\\)"),
    tokens: number("Always-on: +~([\\d,]+) tok"),
  };
}

/** Where Claude Code finds another number of parts, or "" if it agrees. */
export function differences(contents, inventory) {
  const ours = {
    // It counts commands as skills.
    skills: contents.skills.length + contents.commandsInFolders,
    agents: contents.agents.length,
    hooks: contents.hooks.length,
    mcpServers: contents.mcpServers.length,
    languageServers: contents.languageServers.length,
  };
  const found = Object.entries(ours)
    .filter(([kind, count]) => inventory[kind] !== count)
    .map(
      ([kind, count]) =>
        `Claude Code finds ${inventory[kind]} ${kind}, not ${count}`,
    );
  if (Number.isNaN(inventory.tokens)) found.push("Claude Code names no cost");
  return found.join(", ");
}

const kindsOf = (parts) =>
  new Intl.ListFormat("en-GB").format(
    Object.keys(parts).filter((kind) => parts[kind].length),
  );

/** What the parts cost before anyone uses them. */
function costLine(contents, tokens) {
  const { skills, agents, workflows, hooks, mcpServers: servers } = contents;
  const commands = contents.commands.slice(0, contents.commandsInFolders);
  const counted = kindsOf({ skills, commands, agents });
  if (!tokens || !counted) return "";
  // To two digits, because the count is an estimate.
  const step = 10 ** Math.max(1, Math.floor(Math.log10(tokens)) - 1);
  const about = Math.round(tokens / step) * step;
  // 1% of a window of 200,000 tokens. It limits skills and commands, not agents.
  const limited =
    about >= 2_000 && skills.length + commands.length > agents.length;
  const amount =
    tokens < 100
      ? "fewer than 100"
      : `${limited ? "up to " : ""}about ${about.toLocaleString("en-US")}`;
  const more = kindsOf({ workflows, hooks, servers });
  return [
    `The names and descriptions of its ${counted} take ${amount} tokens in every session, by Claude Code's own estimate.`,
    more && `Its ${more} can add more.`,
    limited &&
      "Claude Code keeps 1% of the context window for the list of all skills. Beyond that, it drops the descriptions of the skills that you use least.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The tokens that a page states, or 0. */
function statedCost(section) {
  const [, few, about = "0"] =
    / take (?:(fewer than 100)|(?:up to )?about ([\d,]+)) tokens /.exec(
      section,
    ) ?? [];
  return few ? 99 : Number(about.replaceAll(",", ""));
}

const HEADING = "## What is in it";

/**
 * The page with the list of the parts, what they cost in a session, and the
 * date on which one of the two changed. Without `tokens`, the cost stays.
 */
export function withContents(page, contents, date, tokens) {
  const found = contentsList(contents);
  if (!found) throw new Error("the plugin has no parts");
  const start = page.indexOf(`\n${HEADING}\n`);
  if (start < 0) throw new Error(`the page has no "${HEADING}"`);
  const from = start + HEADING.length + 2;
  const next = page.slice(from).search(/^## /m);
  const end = next < 0 ? page.length : from + next;
  const before = statedCost(page.slice(from, end));
  // An estimate that moves by up to a tenth is no news.
  const same = tokens === undefined || Math.abs(tokens - before) <= before / 10;
  const line = costLine(contents, same ? before : tokens);
  const source = `https://github.com/${contents.repo}${contents.folder ? `/tree/HEAD/${contents.folder}` : ""}`;
  const section = `
${found}
${line ? `\n${line}\n` : ""}
Read from [its source](${source}) on `;
  if (page.startsWith(section, from)) return page;
  return `${page.slice(0, from)}${section}${date}.

${page.slice(end)}`;
}
