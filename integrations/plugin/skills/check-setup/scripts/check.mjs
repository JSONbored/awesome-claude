#!/usr/bin/env node
// Lists the MCP servers, plugins, skills, hooks and instruction files of the
// coding agents on this computer, and what looks wrong with them. Run it in the
// project's folder:
//
//   node check.mjs          a report to read
//   node check.mjs --json   the same as JSON
//
// It only reads files. It sends nothing and changes nothing. When it finds a
// key, it names the setting and the file, never the key: the values of settings,
// arguments and web addresses stay out of the report.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { IS_PATH, keysOf, LOCAL_HOST, REFERENCE } from "./keys.mjs";
import { parseJson, parseToml } from "./parse.mjs";
import { places } from "./places.mjs";
import { programName, whatItRuns } from "./runs.mjs";

/** Every finding, the most important first. The skill says how to fix each. */
export const FINDINGS = {
  "key-in-git": "a key in plain text, in a file that Git tracks",
  "key-not-ignored":
    "a key in plain text, in a project file that Git does not ignore",
  "unreadable-file": "the app cannot read this file, so nothing in it works",
  "no-type":
    'Claude Code skips a server that has a web address but no "type" setting',
  "program-missing": "the program that starts this server was not found",
  "file-missing": "the file that this server runs does not exist",
  "not-filled-in": "a setting still holds the placeholder of its example",
  "hook-file-missing": "a hook runs a file that does not exist",
  "not-encrypted": "the web address starts with http, so others can read along",
  "skill-link-broken": "a link to a skill that is gone",
  "skill-empty": "a folder without a SKILL.md",
  "skill-no-description":
    "a skill without a description, so the agent cannot tell when to use it",
  "same-server-twice": "one server under two names, so its tools load twice",
  "skill-twice": "two different skills with one name in one app",
  "long-instructions": "instructions above the app's limit",
  "no-fixed-version": "runs whatever version was published last",
  "key-in-file": "a key in plain text, in a file of your own",
};

const CLAUDE_CHARACTERS = 40_000; // per file; Claude Code warns above it
const CODEX_BYTES = 32_768; // for all files together; Codex stops reading there

const isTable = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const wordsIn = (value) =>
  listOf(value).filter((word) => typeof word === "string");

function read(file) {
  try {
    return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
}

/** The items in lists, one list for each key. */
function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items)
    groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups.values()];
}

const doubles = (items, keyOf) =>
  groupBy(items, keyOf).filter((group) => group.length > 1);

export function checkSetup({
  home = os.homedir(),
  cwd = process.cwd(),
  env = process.env,
  platform = process.platform,
} = {}) {
  const at = places({ home, cwd, env, platform });
  const findings = [];
  const show = (somewhere) => {
    const file = path.normalize(somewhere);
    for (const [folder, name] of [
      [at.root, ""],
      [home, "~/"],
    ])
      if (file.startsWith(folder + path.sep))
        return name + path.relative(folder, file).replaceAll("\\", "/");
    return file;
  };
  const report = (id, file, name, detail) =>
    findings.push({ id, file: show(file), name, detail });
  const atHome = (file) =>
    file.replace(/^(?:~|\$HOME|\$\{HOME\})(?=[\\/])/, () => home);

  /** A settings file as an object. One that its app cannot read is reported. */
  const load = (file, strict = false) => {
    const text = read(file);
    if (!text.trim()) return {};
    try {
      const parse = file.endsWith(".toml")
        ? parseToml
        : strict
          ? JSON.parse
          : parseJson;
      const settings = parse(text);
      return isTable(settings) ? settings : {};
    } catch (error) {
      const position = /position (\d+)/.exec(error.message)?.[1];
      const line = position
        ? `line ${text.slice(0, position).split("\n").length}`
        : /^line \d+$/.exec(error.message)?.[0];
      if (!findings.some((one) => one.file === show(file)))
        report("unreadable-file", file, "the whole file", line);
      return {};
    }
  };

  // Which programs exist on this computer.
  const windows = platform === "win32";
  const endings = windows
    ? ["", ...(env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";")]
    : [""];
  const folders = (env.PATH ?? env.Path ?? "").split(windows ? ";" : ":");
  const programExists = (command, folder) =>
    (/[\\/]/.test(command)
      ? [path.resolve(folder, atHome(command))]
      : folders.filter(Boolean).map((one) => path.join(one, command))
    ).some((file) => endings.some((ending) => fs.existsSync(file + ending)));

  // MCP servers.
  const servers = [];
  const started = [];
  for (const { app, scope, file, strict, servers: pick } of at.mcp) {
    const list = pick(load(file, strict));
    const keyFinding = once(() =>
      scope === "project" ? keyFindingFor(file) : "key-in-file",
    );
    for (const [name, server] of Object.entries(isTable(list) ? list : {})) {
      const [command, ...first] = [server?.command ?? []].flat();
      const args = wordsIn([...first, ...listOf(server?.args)]);
      const address = server?.url ?? server?.serverUrl ?? server?.httpUrl;
      if (typeof (address ?? command) !== "string") continue;
      const off = server.disabled === true || server.enabled === false;

      for (const { where, verdict } of keysOf(server, args, address))
        if (verdict === "key") report(keyFinding(), file, name, where);
        else if (!off) report("not-filled-in", file, name, where);

      let runs;
      if (address) {
        const host = URL.canParse(address) ? new URL(address).hostname : "";
        runs = { kind: "web", name: host || "an address from a variable" };
        if (!off && /^http:/i.test(address) && !LOCAL_HOST.test(host))
          report("not-encrypted", file, name, host);
        if (!off && app === "Claude Code" && !server.type)
          report("no-type", file, name);
      } else {
        runs = whatItRuns(command, args);
        const own = typeof server.cwd === "string" ? server.cwd : "";
        const folder = path.resolve(at.root, REFERENCE.test(own) ? "" : own);
        const script = runs.file ?? "";
        if (off || REFERENCE.test(runs.command + script)) {
          // Not started, or known only to the app.
        } else if (!programExists(runs.command, folder))
          report("program-missing", file, name, programName(runs.command));
        else if (
          IS_PATH.test(script) &&
          !fs.existsSync(path.resolve(folder, atHome(script)))
        )
          report("file-missing", file, name, runs.name);
        if (!off && runs.fixed === false)
          report("no-fixed-version", file, name, runs.name);
      }
      servers.push({
        app,
        scope,
        name,
        file: show(file),
        runs: runs.kind,
        target: runs.name,
        off,
      });
      if (!off)
        started.push({
          app,
          name,
          file,
          same: [app, address, command, ...args],
        });
    }
  }
  for (const group of doubles(started, ({ same }) => same.join("\0")))
    if (group.some(({ name }) => name !== group[0].name)) {
      const names = group.map(({ name }) => name).join(", ");
      report("same-server-twice", group[1].file, names);
    }

  // Skills.
  const skills = [];
  for (const { app, scope, file: folder } of at.skills) {
    for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
      const own = path.join(folder, name);
      if (name.startsWith(".")) continue;
      if (!fs.existsSync(own)) {
        report("skill-link-broken", own, name);
        continue;
      }
      if (!fs.statSync(own).isDirectory()) continue;
      const text = read(path.join(own, "SKILL.md"));
      const header = /^---\r?\n(.*?)\r?\n---/s.exec(text)?.[1] ?? "";
      if (!text) report("skill-empty", own, name);
      else if (!/^description:\s*\S/m.test(header))
        report("skill-no-description", own, name);
      skills.push({ app, scope, name, own, real: fs.realpathSync(own) });
    }
  }
  for (const group of doubles(skills, ({ app, name }) => `${app}\0${name}`))
    if (group.some(({ real }) => real !== group[0].real))
      report("skill-twice", group[1].own, group[0].name, group[0].app);

  // Hooks.
  const hooks = [];
  const projectFolder =
    /\$\{CLAUDE_PROJECT_DIR\}|\$CLAUDE_PROJECT_DIR\b|\$\(git rev-parse --show-toplevel\)/g;
  for (const { app, file } of at.hooks) {
    const events = load(file).hooks;
    for (const [event, groups] of Object.entries(isTable(events) ? events : {}))
      for (const hook of listOf(groups).flatMap((one) => listOf(one?.hooks))) {
        const command = [hook?.command ?? "", ...wordsIn(hook?.args)].join(" ");
        const scripts = shellWords(
          command.replace(projectFolder, () => at.root.replaceAll("\\", "/")),
        )
          .map(atHome)
          .filter(
            (word) =>
              IS_PATH.test(word) &&
              !/[$*]/.test(word) &&
              /\.(?:sh|bash|zsh|py|rb|pl|ps1|[cm]?[jt]s)$/.test(word),
          );
        for (const script of scripts)
          if (!fs.existsSync(path.resolve(at.root, script)))
            report("hook-file-missing", file, event, show(script));
        const runs = scripts.map(show).join(", ") || hook?.type || "command";
        hooks.push({ app, file: show(file), event, runs });
      }
  }

  // Instruction files.
  const instructions = [];
  const codex = load(at.codexConfig);
  let codexBytes = 0;
  for (const { app, file } of at.instructions) {
    const text = read(file);
    if (!text) continue;
    if (app === "Codex") {
      const size = Buffer.byteLength(text);
      const limit = Number(codex.project_doc_max_bytes) || CODEX_BYTES;
      codexBytes += size;
      instructions.push({ app, file: show(file), size, unit: "bytes" });
      if (codexBytes > limit)
        report("long-instructions", file, app, `${codexBytes} of ${limit}`);
    } else {
      const size = text.length;
      instructions.push({ app, file: show(file), size, unit: "characters" });
      if (size > CLAUDE_CHARACTERS)
        report(
          "long-instructions",
          file,
          app,
          `${size} of ${CLAUDE_CHARACTERS}`,
        );
    }
  }

  // Plugins.
  const plugins = [];
  const installed = load(at.claudePlugins, true).plugins;
  for (const [name, installs] of Object.entries(installed ?? {}))
    for (const { version, lastUpdated } of listOf(installs))
      plugins.push({
        app: "Claude Code",
        name,
        version,
        updated: String(lastUpdated ?? "").slice(0, 10),
      });
  for (const [name, plugin] of Object.entries(codex.plugins ?? {}))
    plugins.push({ app: "Codex", name, off: plugin?.enabled === false });

  const order = Object.keys(FINDINGS);
  findings.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return {
    project: at.root,
    servers,
    plugins,
    skills: skills.map(({ app, scope, name }) => ({ app, scope, name })),
    hooks,
    instructions,
    findings,
  };
}

const once = (make) => {
  let value;
  return () => (value ??= make());
};

/** The finding for a key in a project's file, which others may get to see. */
function keyFindingFor(file) {
  const git = (...args) => {
    try {
      const options = { stdio: "ignore", timeout: 5000 };
      execFileSync("git", ["-C", path.dirname(file), ...args], options);
      return true;
    } catch {
      return false;
    }
  };
  if (git("ls-files", "--error-unmatch", "--", file)) return "key-in-git";
  return git("rev-parse", "--is-inside-work-tree") &&
    !git("check-ignore", "-q", "--", file)
    ? "key-not-ignored"
    : "key-in-file";
}

/** The words of a shell command. `"$DIR"/a.sh` is one word. */
function shellWords(command) {
  const word = /(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s"'\\;|&<>()])+/g;
  const quoted = /"((?:\\.|[^"\\])*)"|'([^']*)'|\\(.)/g;
  return [...command.matchAll(word)].map(([part]) =>
    part.replace(
      quoted,
      (_all, double, single, one) => double ?? single ?? one,
    ),
  );
}

export function formatReport(result) {
  const { servers, plugins, skills, hooks, instructions, findings } = result;
  const lines = [];
  const section = (title, rows) =>
    lines.push(
      "",
      `${title} (${rows.length})`,
      ...rows.map((row) => `  ${row}`),
    );
  const off = (row) => (row.off ? " (turned off in the settings)" : "");

  lines.push(`Project: ${result.project}`);
  lines.push("A path without ~/ is in the project. Values are never shown.");
  section(
    "MCP servers",
    servers.map(
      (row) =>
        `${row.app}, ${row.scope}: ${row.name} -> ${row.runs} ${row.target}${off(row)}`,
    ),
  );
  section(
    "Plugins",
    plugins.map((row) => {
      const version = row.version ? ` ${row.version}` : "";
      const updated = row.updated ? `, updated ${row.updated}` : "";
      return `${row.app}: ${row.name}${version}${updated}${off(row)}`;
    }),
  );
  lines.push("", `Skills (${skills.length})`);
  for (const group of groupBy(skills, (row) => `${row.app}, ${row.scope}`))
    lines.push(
      `  ${group[0].app}, ${group[0].scope}: ${group.map(({ name }) => name).join(", ")}`,
    );
  section(
    "Hooks",
    hooks.map((row) => `${row.app}, ${row.file}, ${row.event}: ${row.runs}`),
  );
  section(
    "Instruction files",
    instructions.map(
      (row) => `${row.app}: ${row.file}, ${row.size} ${row.unit}`,
    ),
  );
  lines.push("", `Findings (${findings.length})`);
  for (const [id, meaning] of Object.entries(FINDINGS)) {
    const rows = findings.filter((finding) => finding.id === id);
    if (rows.length) lines.push(`  ${id}: ${meaning}`);
    for (const { file, name, detail } of rows)
      lines.push(`    ${file}: ${name}${detail ? ` (${detail})` : ""}`);
  }
  return `${lines.join("\n")}\n`;
}

// Node resolves links in this file's own path, but not in the one it was given.
const called = process.argv[1] && fs.realpathSync(process.argv[1]);
if (called === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const result = checkSetup();
  process.stdout.write(
    process.argv.includes("--json")
      ? `${JSON.stringify(result, null, 2)}\n`
      : formatReport(result),
  );
}
