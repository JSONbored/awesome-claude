/**
 * Pure helpers of `heyclaude-mcp install`.
 *
 * The command asks the HeyClaude site for an entry's install plan (built in
 * packages/registry/src/install-plan-lib.js) and carries it out. Nothing here
 * touches the filesystem or the network: argument parsing, where a step may be
 * written, and what a step does to a file's current content are all decided
 * from plain values, so `install.js` only reads, prints and writes.
 *
 * A plan is data from a server. Before anything is written, each step's path
 * is checked against the locations harnesses load from, so a plan can never
 * name a file outside them.
 */
import path from "node:path";

import { SITE_URL } from "./platforms-lib.js";

export const INSTALL_CLIENTS = [
  "claude-code",
  "codex",
  "cursor",
  "windsurf",
  "gemini",
];

const ENTRY_KEY = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const MAX_ENTRIES = 25;

// Every location a plan may write, relative to the project or home directory.
const ALLOWED_PATHS = [
  /^\.claude\/(?:agents|commands|rules)\/[A-Za-z0-9][A-Za-z0-9:_-]*\.md$/,
  /^\.claude\/(?:hooks|statuslines)\/[A-Za-z0-9][A-Za-z0-9_-]*\.(?:sh|bash|py|js|mjs|cjs|ts)$/,
  /^\.claude\/settings\.json$/,
  /^\.codex\/agents\/[a-z0-9][a-z0-9-]*\.toml$/,
  /^\.codex\/(?:config\.toml|AGENTS\.md)$/,
  /^\.cursor\/rules\/[a-z0-9][a-z0-9-]*\.mdc$/,
  /^\.cursor\/mcp\.json$/,
  /^\.devin\/rules\/[a-z0-9][a-z0-9-]*\.md$/,
  /^\.gemini\/settings\.json$/,
  /^\.mcp\.json$/,
  /^AGENTS\.md$/,
];

export const installHelpText = `Usage:
  heyclaude-mcp install <category>/<slug>... [options]

Prints the files an entry needs for your coding agent and, with --write,
writes them. Without --write nothing on disk changes.

Options:
  --client <id>     ${INSTALL_CLIENTS.join(", ")}. Default claude-code.
  --write           Write the files. Default is to print the plan only.
  --global          Use the per-user location under your home directory
                    instead of the current project.
  --dir <path>      Project directory. Default is the current directory.
  --force           Replace a file or server entry that already exists
                    with different content. A server in Codex's config.toml
                    has to be changed by hand.
  --allow-scripts   Install hooks and statuslines without asking. They are
                    scripts your coding agent runs on its own; without this
                    flag the command shows the script and asks first.
  --json            Print the result as JSON.
  --help, -h        Print this help text.

Examples:
  heyclaude-mcp install agents/api-builder-agent
  heyclaude-mcp install mcp/github-mcp-server --client cursor --write

With --write the command records what it installed in
.heyclaude/installed.json. See also: heyclaude-mcp list, heyclaude-mcp update.
`;

export const listHelpText = `Usage:
  heyclaude-mcp list [options]

Prints the entries recorded as installed in this project and the files each
one wrote, noting a file that was changed or removed since. Reads only
.heyclaude/installed.json and those files; it contacts nothing.

Options:
  --global          List what is installed for your user instead of the
                    current project.
  --dir <path>      Project directory. Default is the current directory.
  --json            Print the result as JSON.
  --help, -h        Print this help text.
`;

export const updateHelpText = `Usage:
  heyclaude-mcp update [<category>/<slug>...] [options]

Checks the installed entries against the site and, with --write, brings them
up to date. Names no entry to check all of them. A file you changed since it
was installed is left alone unless you pass --force.

Options:
  --write           Write the changes. Default is to print them only.
  --global          Update what is installed for your user instead of the
                    current project.
  --dir <path>      Project directory. Default is the current directory.
  --force           Also replace files and server entries you changed.
  --allow-scripts   Update hooks and statuslines without asking. Without this
                    flag the command shows the new script and asks first.
  --json            Print the result as JSON.
  --help, -h        Print this help text.
`;

function flagValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("-"))
    throw new Error(`${flag} requires a value.`);
  return value;
}

/**
 * Parses the arguments after `install`, `list` or `update`. Throws on anything
 * the command does not know or does not take.
 */
export function parseInstallArgs(argv = [], env = {}, command = "install") {
  const refuse = (flag) => {
    throw new Error(`heyclaude-mcp ${command} does not take ${flag}.`);
  };
  const options = {
    entries: [],
    client: "claude-code",
    write: false,
    global: false,
    force: false,
    allowScripts: false,
    json: false,
    help: false,
    dir: "",
    siteUrl: String(env.HEYCLAUDE_SITE_URL || SITE_URL).replace(/\/+$/, ""),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--global") options.global = true;
    else if (arg === "--json") options.json = true;
    else if (
      command === "list" &&
      ["--write", "--force", "--allow-scripts", "--client"].includes(arg)
    )
      refuse(arg);
    else if (arg === "--write") options.write = true;
    else if (arg === "--force") options.force = true;
    else if (arg === "--allow-scripts") options.allowScripts = true;
    else if (arg === "--client") {
      // An update uses the client each entry was installed for.
      if (command === "update") refuse(arg);
      options.client = flagValue(argv, index, arg);
      index += 1;
    } else if (arg === "--dir") {
      options.dir = flagValue(argv, index, arg);
      index += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (command === "list") {
      refuse("entries");
    } else {
      // A stack link lists entries separated by commas.
      for (const key of arg.split(",").filter(Boolean)) {
        const normalized = key.replace(":", "/");
        if (!ENTRY_KEY.test(normalized))
          throw new Error(`Not an entry: ${key}. Use <category>/<slug>.`);
        if (!options.entries.includes(normalized))
          options.entries.push(normalized);
      }
    }
  }
  if (options.help) return options;
  if (!INSTALL_CLIENTS.includes(options.client))
    throw new Error(
      `Unknown client: ${options.client}. Use one of: ${INSTALL_CLIENTS.join(", ")}.`,
    );
  if (command === "install" && !options.entries.length)
    throw new Error("Name at least one entry, as <category>/<slug>.");
  if (options.entries.length > MAX_ENTRIES)
    throw new Error(`At most ${MAX_ENTRIES} entries per run.`);
  if (options.global && options.dir)
    throw new Error("--global and --dir cannot be used together.");
  let site;
  try {
    site = new URL(options.siteUrl);
  } catch {
    throw new Error("HEYCLAUDE_SITE_URL is not a URL.");
  }
  const local = ["localhost", "127.0.0.1"].includes(site.hostname);
  if (site.protocol !== "https:" && !(site.protocol === "http:" && local))
    throw new Error("HEYCLAUDE_SITE_URL must use https.");
  return options;
}

/** The URL of an entry's install plan. */
export function installPlanUrl(siteUrl, entryKey, client) {
  const [category, slug] = entryKey.split("/");
  return `${siteUrl}/api/registry/entries/${category}/${slug}/install?client=${encodeURIComponent(client)}`;
}

/**
 * The absolute file a step writes, or an error. `scope.global` selects the
 * home directory; a step with no per-user location cannot be installed there.
 */
export function resolveStepTarget(step, scope) {
  const relative = scope.global ? step?.globalPath : step?.path;
  if (typeof relative !== "string" || !relative)
    return {
      error: scope.global
        ? "This file has no per-user location. Run without --global."
        : "The plan names no file for this step.",
    };
  if (!ALLOWED_PATHS.some((pattern) => pattern.test(relative)))
    return {
      error: `The plan names a file outside agent folders: ${relative}`,
    };
  // The settings file holds permissions and environment as well. A plan may
  // only add a hook to it or set the status line, never write it or any other
  // key.
  if (
    relative === ".claude/settings.json" &&
    !(
      step.action === "merge-hooks" ||
      (step.action === "merge-json" && step.key === "statusLine")
    )
  )
    return {
      error: `The plan names a file outside agent folders: ${relative}`,
    };
  const base = path.resolve(scope.global ? scope.home : scope.dir);
  const target = path.resolve(base, relative);
  if (
    target !== path.join(base, relative) ||
    !target.startsWith(base + path.sep)
  )
    return { error: `The plan names a file outside ${base}: ${relative}` };
  return { target, relative };
}

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const sameJson = (left, right) =>
  JSON.stringify(sortKeys(left)) === JSON.stringify(sortKeys(right));

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sortKeys(value[key])]),
  );
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The servers of a block for Codex's config.toml that the file defines already.
 * Codex does not start when a file defines one server twice.
 */
function serversDefinedTwice(existing, block) {
  const names = [
    ...block.matchAll(/^\[mcp_servers\.(?:"([^"]+)"|'([^']+)'|([\w-]+))/gm),
  ].map(([, double, single, bare]) => double ?? single ?? bare);
  // TOML can also define a server below [mcp_servers], without that prefix.
  const prefix = /^\s*\[\s*["']?mcp_servers["']?\s*\]/m.test(existing)
    ? "(?:mcp_servers\\s*\\.\\s*)?"
    : "[\"']?mcp_servers[\"']?\\s*\\.\\s*";
  return [...new Set(names)].filter((name) =>
    new RegExp(
      `^\\s*\\[?\\s*${prefix}["']?${escapeRegExp(name)}["']?\\s*[\\].=]`,
      "m",
    ).test(existing),
  );
}

/**
 * What a step does to a file. `existing` is the file's current text, or null
 * when it does not exist. Returns `{ status, content?, message? }` where
 * status is `create`, `update`, `unchanged` or `conflict`. A conflict leaves
 * the file alone; `force` turns it into an update. `installed` is the block
 * that an earlier install appended, when it is still there as it was.
 */
export function applyStep(
  step,
  existing,
  { force = false, installed = "" } = {},
) {
  const content = typeof step?.content === "string" ? step.content : "";
  if (step?.action === "write") {
    if (!content) return { status: "conflict", message: "The step is empty." };
    if (existing === null) return { status: "create", content };
    if (existing === content) return { status: "unchanged" };
    return force
      ? { status: "update", content }
      : {
          status: "conflict",
          message:
            "A different file is already there. Use --force to replace it.",
        };
  }
  if (step?.action === "append") {
    if (!content) return { status: "conflict", message: "The step is empty." };
    if (existing === null) return { status: "create", content };
    if (existing.replaceAll("\r\n", "\n").includes(content.trim()))
      return { status: "unchanged" };
    const rest = installed ? existing.replace(installed, "") : existing;
    const twice = String(step.path).endsWith(".toml")
      ? serversDefinedTwice(rest, content)
      : [];
    if (twice.length)
      return {
        status: "conflict",
        message: `Already in the file: ${twice.join(", ")}. Codex does not start when a server is there twice. Change it by hand.`,
      };
    if (installed)
      return {
        status: "update",
        content: existing.replace(installed, () => content.trim()),
      };
    const gap =
      existing.endsWith("\n\n") || !existing
        ? ""
        : existing.endsWith("\n")
          ? "\n"
          : "\n\n";
    return { status: "update", content: `${existing}${gap}${content}` };
  }
  if (step?.action === "merge-json") {
    const key = step.key;
    if (
      typeof key !== "string" ||
      !isRecord(step.value) ||
      !Object.keys(step.value).length
    )
      return { status: "conflict", message: "The step is empty." };
    let document = {};
    if (existing !== null && existing.trim()) {
      try {
        document = JSON.parse(existing);
      } catch {
        return {
          status: "conflict",
          message:
            "The file is not valid JSON. Fix it or add the entry by hand.",
        };
      }
      if (!isRecord(document))
        return {
          status: "conflict",
          message: "The file is not a JSON object.",
        };
    }
    const current = document[key] === undefined ? {} : document[key];
    if (!isRecord(current))
      return {
        status: "conflict",
        message: `"${key}" in the file is not an object.`,
      };
    const merged = { ...current };
    const clashes = [];
    let changed = false;
    for (const [name, value] of Object.entries(step.value)) {
      // Names such as __proto__ would change the object instead of adding a key.
      if (["__proto__", "constructor", "prototype"].includes(name))
        return {
          status: "conflict",
          message: `Refusing the entry name ${name}.`,
        };
      if (Object.hasOwn(current, name)) {
        if (sameJson(current[name], value)) continue;
        if (!force) {
          clashes.push(name);
          continue;
        }
      }
      merged[name] = value;
      changed = true;
    }
    if (clashes.length)
      return {
        status: "conflict",
        message: `Already defined with different settings: ${clashes.join(", ")}. Use --force to replace.`,
      };
    if (!changed) return { status: "unchanged" };
    return {
      status: existing === null ? "create" : "update",
      content: `${JSON.stringify({ ...document, [key]: merged }, null, 2)}\n`,
    };
  }
  if (step?.action === "merge-hooks") {
    if (!isRecord(step.value) || !Object.keys(step.value).length)
      return { status: "conflict", message: "The step is empty." };
    let document = {};
    if (existing !== null && existing.trim()) {
      try {
        document = JSON.parse(existing);
      } catch {
        return {
          status: "conflict",
          message:
            "The file is not valid JSON. Fix it or add the hook by hand.",
        };
      }
      if (!isRecord(document))
        return {
          status: "conflict",
          message: "The file is not a JSON object.",
        };
    }
    const current = document.hooks === undefined ? {} : document.hooks;
    if (!isRecord(current))
      return {
        status: "conflict",
        message: '"hooks" in the file is not an object.',
      };
    const merged = { ...current };
    let changed = false;
    for (const [event, groups] of Object.entries(step.value)) {
      if (["__proto__", "constructor", "prototype"].includes(event))
        return {
          status: "conflict",
          message: `Refusing the event name ${event}.`,
        };
      if (!Array.isArray(groups))
        return { status: "conflict", message: "The step is malformed." };
      const present = Object.hasOwn(current, event) ? current[event] : [];
      if (!Array.isArray(present))
        return {
          status: "conflict",
          message: `"hooks.${event}" in the file is not a list.`,
        };
      // A hook is added once: a group already in the list is left alone, and
      // nothing that is there is removed or reordered.
      const added = groups.filter(
        (group) =>
          !present.some((existingGroup) => sameJson(existingGroup, group)),
      );
      if (!added.length) continue;
      merged[event] = [...present, ...added];
      changed = true;
    }
    if (!changed) return { status: "unchanged" };
    return {
      status: existing === null ? "create" : "update",
      content: `${JSON.stringify({ ...document, hooks: merged }, null, 2)}\n`,
    };
  }
  return {
    status: "conflict",
    message: `Unknown step: ${String(step?.action)}`,
  };
}

const VERBS = {
  create: { plan: "would create", done: "created" },
  update: { plan: "would update", done: "updated" },
  unchanged: { plan: "already up to date", done: "already up to date" },
  conflict: { plan: "cannot write", done: "skipped" },
};

/**
 * The text printed for one entry. `results` holds one
 * `{ relative, status, message, content }` per step, in order.
 */
export function renderInstallReport(plan, results, { write, showContent }) {
  const lines = [
    `${plan.title || plan.entry} (${plan.entry}) for ${plan.client}`,
  ];
  if (!plan.supported) {
    lines.push(`  ${plan.reason}`, `  ${plan.url}`);
    return lines.join("\n");
  }
  for (const result of results) {
    const verb = VERBS[result.status][write ? "done" : "plan"];
    lines.push(`  ${verb}: ${result.relative ?? "(no file)"}`);
    if (result.message) lines.push(`    ${result.message}`);
    if (showContent && result.content && result.status !== "unchanged")
      lines.push(
        ...result.content
          .trimEnd()
          .split("\n")
          .map((line) => `    | ${line}`),
      );
  }
  for (const note of plan.notes ?? [])
    lines.push(`  ${note.kind}: ${note.text}`);
  lines.push(`  ${plan.url}`);
  return lines.join("\n");
}

/**
 * Whether a plan installs something the coding agent runs on its own: a
 * script file, or a hook registration. Decided from the steps, not from the
 * plan's own flag, so a plan cannot understate what it does.
 */
export function planRunsCode(plan) {
  return (Array.isArray(plan?.steps) ? plan.steps : []).some(
    (step) =>
      step?.executable === true ||
      step?.action === "merge-hooks" ||
      (typeof step?.path === "string" &&
        /^\.claude\/(?:hooks|statuslines)\/|^\.claude\/settings\.json$/.test(
          step.path,
        )),
  );
}

/** Whether a plan response has the shape this client understands. */
export function isInstallPlan(value) {
  return (
    isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.entry === "string" &&
    typeof value.supported === "boolean" &&
    Array.isArray(value.steps)
  );
}
