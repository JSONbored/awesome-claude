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
// arguments and web addresses stay out of the report, and `printable` hides
// what could still be one.

import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";

import { createContext } from "./context.mjs";
import { checkHooks } from "./hooks.mjs";
import { oneLine, printable } from "./keys.mjs";
import { places } from "./places.mjs";
import { checkServers } from "./servers.mjs";
import { checkSkills } from "./skills.mjs";
import { entriesOf, listOf } from "./values.mjs";

/** Every finding, the most important first. The skill says how to fix each. */
export const FINDINGS = {
  "key-in-git": "a key in plain text, in a file that Git tracks",
  "key-not-ignored":
    "a key in plain text, in a project file that Git does not ignore",
  "unreadable-file": "the app cannot read this file, so nothing in it works",
  "servers-not-read": "the app does not see the servers in this file",
  "server-skipped": "the app skips this server",
  "program-missing": "the program that starts this server was not found",
  "file-missing": "the file that this server runs does not exist",
  "variable-form": "the app does not replace a variable in this form",
  "variable-not-set": "a variable in the settings has no value",
  "setting-ignored": "the app ignores a setting",
  "not-filled-in": "a setting still holds the placeholder of its example",
  "hidden-space": "a value starts or ends with a space or a line break",
  "hook-file-missing": "a hook runs a file that does not exist",
  "not-encrypted": "the web address starts with http, so others can read along",
  "skill-link-broken": "a link to a skill that is gone",
  "skill-too-deep":
    "skills in an inner folder, where Claude Code does not look for them",
  "skill-empty": "a folder without a skill in it",
  "skill-no-description": "a skill without a description",
  "same-server-twice": "one server under two names, with the same settings",
  "skill-twice": "two skills with one name in one app",
  "long-instructions": "instructions above the app's limit",
  "random-address": "a web address with a random part, which can be a key",
  "no-fixed-version": "the settings name no fixed version",
  "key-in-file": "a key in plain text, in a file of your own",
};

const CLAUDE_CHARACTERS = 40_000; // for each file; Claude Code warns above it
const CODEX_BYTES = 32_768; // for a project's files; Codex stops reading there

function checkInstructions(at, { load, read, report, show }) {
  const codexLimit =
    Number(load(at.codexConfig).project_doc_max_bytes) || CODEX_BYTES;
  const rows = [];
  for (const { app, scope, file } of at.instructions) {
    const text = read(file);
    if (!text) continue;
    const codex = app === "Codex";
    const size = codex ? Buffer.byteLength(text) : text.length;
    const limit = codex ? codexLimit : CLAUDE_CHARACTERS;
    if (size > limit && !(codex && scope === "user"))
      report("long-instructions", file, app, {
        setting: `${size} of ${limit}`,
      });
    const unit = codex ? "bytes" : "characters";
    rows.push({ app, file: show(file), size, unit });
  }
  return rows;
}

function listPlugins(at, { load }) {
  const rows = [];
  // The project's settings come after the user's, and win.
  const turnedOn = Object.assign(
    {},
    ...at.claudeSettings.map(({ file }) => load(file, true).enabledPlugins),
  );
  const { plugins } = load(at.claudePlugins, true);
  for (const [name, installs] of entriesOf(plugins))
    for (const install of listOf(installs))
      if (!install?.projectPath || at.isHere(install.projectPath))
        rows.push({
          app: "Claude Code",
          name,
          version: String(install?.version ?? ""),
          updated: String(install?.lastUpdated ?? "").slice(0, 10),
          off: turnedOn[name] === false,
        });
  for (const [name, plugin] of entriesOf(load(at.codexConfig).plugins))
    rows.push({ app: "Codex", name, off: plugin?.enabled === false });
  return rows;
}

// The texts that are a part of a command or an address. The others are names
// that the user chose, and words of ours.
const FROM_COMMANDS = new Set(["target", "detail", "runs"]);

export function checkSetup(options = {}) {
  const computer = {
    home: os.homedir(),
    cwd: process.cwd(),
    env: process.env,
    platform: process.platform,
    ...options,
  };
  const at = places(computer);
  const context = createContext(computer, at.root);
  const part = (file, check) =>
    context.attempt(file, () => check(at, context)) ?? [];
  const result = {
    project: at.root,
    servers: part("MCP servers", checkServers),
    plugins: part("plugins", listPlugins),
    skills: part("skills", checkSkills),
    hooks: part("hooks", checkHooks),
    instructions: part("instructions", checkInstructions),
    findings: context.findings,
    skipped: [...context.skipped],
  };
  result.nothing =
    !context.foundSettings() &&
    !result.skills.length &&
    !result.instructions.length &&
    !result.findings.length;
  const order = Object.keys(FINDINGS);
  result.findings.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // Every text passes this one gate, wherever it came from.
  return JSON.parse(JSON.stringify(result), (key, value) => {
    if (typeof value !== "string") return value;
    if (key === "project") return oneLine(value);
    return printable(value, FROM_COMMANDS.has(key) ? context.secrets : null);
  });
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
  const off = (row) => (row.off ? " (turned off)" : "");

  lines.push(`Project: ${result.project}`);
  lines.push("A path without ~/ is in the project. Values are never shown.");
  if (result.nothing)
    lines.push(
      "",
      "No settings of a coding agent were found on this computer.",
    );
  section(
    "MCP servers",
    servers.map(
      (row) =>
        `${row.app}, ${row.scope}: ${row.name} -> ${row.kind} ${row.target}${off(row)}`,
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
  const folders = new Map();
  for (const { app, scope, name } of skills) {
    const place = `${app}, ${scope}`;
    folders.set(place, [...(folders.get(place) ?? []), name]);
  }
  for (const [place, names] of folders)
    lines.push(`  ${place}: ${names.join(", ")}`);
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
  if (result.skipped.length) section("Could not be checked", result.skipped);
  lines.push("", `Findings (${findings.length})`);
  for (const [id, meaning] of Object.entries(FINDINGS)) {
    const rows = findings.filter((finding) => finding.id === id);
    if (rows.length) lines.push(`  ${id}: ${meaning}`);
    for (const { file, name, setting, detail } of rows) {
      const about = setting ?? detail;
      lines.push(`    ${file}: ${name}${about ? ` (${about})` : ""}`);
    }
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
