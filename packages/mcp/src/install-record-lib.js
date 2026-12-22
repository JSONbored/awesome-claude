/**
 * Pure helpers for the record `heyclaude-mcp install` keeps of what it wrote.
 *
 * The record is one JSON file, `.heyclaude/installed.json`, in the project (or
 * in the home directory with --global). It names each installed entry, the
 * client it was installed for and the files that install touched, with a hash
 * of what was written. `heyclaude-mcp list` reads it, and `heyclaude-mcp
 * update` uses the hashes to tell a file nobody edited (safe to replace with a
 * newer version) from one that was changed by hand (left alone).
 *
 * The record is a file in a project, so it may be edited or come from someone
 * else. Everything read from it is checked: entries and clients against the
 * forms the command accepts, and files against the locations a plan may write.
 * Nothing here touches the filesystem or the network.
 */
import { createHash } from "node:crypto";

import { isServerBlock, tableEnds } from "./append-block-lib.js";
import { INSTALL_CLIENTS, resolveStepTarget } from "./install-lib.js";

export const INSTALL_RECORD_PATH = ".heyclaude/installed.json";

const ENTRY_KEY = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const HASH = /^[a-f0-9]{64}$/;
const ACTIONS = ["write", "append", "merge-json", "merge-hooks"];
const MAX_RECORDS = 500;
const MAX_FILES = 20;

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sortKeys(value[key])]),
  );
}

/** The SHA-256 of a text, as hex. */
export function contentHash(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

/** The hash of a JSON value, the same whatever order its keys are in. */
export function valueHash(value) {
  return contentHash(JSON.stringify(sortKeys(value)));
}

function cleanFile(file) {
  if (!isRecord(file) || typeof file.path !== "string") return null;
  if (!ACTIONS.includes(file.action)) return null;
  const clean = { path: file.path, action: file.action };
  // Records of older versions have a hash only for a file that was written.
  if (typeof file.sha256 === "string" && HASH.test(file.sha256))
    clean.sha256 = file.sha256;
  else if (file.action === "write") return null;
  if (file.action === "append" && Number.isInteger(file.length))
    clean.length = file.length;
  if (file.action === "merge-json") {
    if (typeof file.key !== "string" || !isRecord(file.values)) return null;
    clean.key = file.key;
    clean.values = {};
    for (const [name, hash] of Object.entries(file.values))
      if (typeof hash === "string" && HASH.test(hash))
        clean.values[name] = hash;
  }
  return clean;
}

function cleanRecord(record) {
  if (!isRecord(record)) return null;
  if (typeof record.entry !== "string" || !ENTRY_KEY.test(record.entry))
    return null;
  if (!INSTALL_CLIENTS.includes(record.client)) return null;
  const files = (Array.isArray(record.files) ? record.files : [])
    .slice(0, MAX_FILES)
    .map(cleanFile)
    .filter(Boolean);
  const date = (value) =>
    typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : "";
  return {
    entry: record.entry,
    client: record.client,
    title: typeof record.title === "string" ? record.title.slice(0, 200) : "",
    installedAt: date(record.installedAt),
    updatedAt: date(record.updatedAt),
    files,
  };
}

/**
 * Reads the record file's text. `null` (no file) gives an empty record.
 * Throws when the text is not a record, so a damaged file is reported instead
 * of being silently replaced. Returns `{ installs }`, sorted by entry.
 */
export function parseInstallRecord(text) {
  if (text === null || !String(text).trim()) return { installs: [] };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${INSTALL_RECORD_PATH} is not valid JSON.`);
  }
  if (
    !isRecord(parsed) ||
    parsed.schemaVersion !== 1 ||
    !Array.isArray(parsed.installs)
  )
    throw new Error(
      `${INSTALL_RECORD_PATH} is not a record this version understands.`,
    );
  const seen = new Set();
  const installs = [];
  for (const raw of parsed.installs.slice(0, MAX_RECORDS)) {
    const record = cleanRecord(raw);
    if (!record) continue;
    const id = `${record.client}:${record.entry}`;
    if (seen.has(id)) continue;
    seen.add(id);
    installs.push(record);
  }
  return { installs: sortInstalls(installs) };
}

function sortInstalls(installs) {
  return [...installs].sort(
    (a, b) =>
      a.entry.localeCompare(b.entry) || a.client.localeCompare(b.client),
  );
}

/** The record file's text. */
export function serializeInstallRecord(record) {
  return `${JSON.stringify(
    { schemaVersion: 1, installs: sortInstalls(record.installs) },
    null,
    2,
  )}\n`;
}

/** The hash of what a step writes. */
const stepHash = (step) =>
  step.action === "merge-hooks"
    ? valueHash(step.value)
    : contentHash(
        step.action === "append" ? step.content.trim() : step.content,
      );

/**
 * What an install leaves in the record for one step, or null for a step that
 * was not written. `result` is the step's outcome with its `relative` path.
 */
function fileOfStep(step, result) {
  if (!result?.relative || result.status === "conflict") return null;
  const file = { path: result.relative, action: step.action };
  if (step.action !== "merge-json") file.sha256 = stepHash(step);
  if (step.action === "append") file.length = step.content.trim().length;
  if (step.action === "merge-json") {
    file.key = step.key;
    file.values = Object.fromEntries(
      Object.entries(step.value).map(([name, value]) => [
        name,
        valueHash(value),
      ]),
    );
  }
  return file;
}

/**
 * The record after an entry was installed or updated. `results` holds one
 * outcome per plan step, in order. The first install date is kept.
 */
export function recordInstall(record, plan, results, now) {
  const previous = record.installs.find(
    (item) => item.entry === plan.entry && item.client === plan.client,
  );
  const files = plan.steps
    .map((step, index) =>
      results[index]?.status === "removed"
        ? recordedFile(previous, results[index].relative, step.action)
        : fileOfStep(step, results[index]),
    )
    .filter(Boolean);
  const next = {
    entry: plan.entry,
    client: plan.client,
    title: String(plan.title ?? "").slice(0, 200),
    installedAt: previous?.installedAt || now,
    updatedAt: now,
    files,
  };
  return {
    installs: sortInstalls([
      ...record.installs.filter((item) => item !== previous),
      next,
    ]),
  };
}

/** The recorded file for a step's path, if the entry's record has one. */
function recordedFile(install, relative, action) {
  return (install?.files ?? []).find(
    (file) => file.path === relative && file.action === action,
  );
}

/**
 * Whether a step may replace what is on disk because nobody changed it since
 * it was installed. True for a written file whose text still has the recorded
 * hash, and for a JSON merge whose entries still have the recorded values.
 * Anything else keeps the usual rule: a difference is a conflict unless forced.
 */
export function unchangedSinceInstall(install, step, relative, existing) {
  if (existing === null) return false;
  const file = recordedFile(install, relative, step?.action);
  if (!file) return false;
  if (step.action === "write") return contentHash(existing) === file.sha256;
  if (step.action === "merge-json") {
    let document;
    try {
      document = JSON.parse(existing);
    } catch {
      return false;
    }
    const current = isRecord(document) ? document[step.key] : undefined;
    if (!isRecord(current) || file.key !== step.key || !isRecord(step.value))
      return false;
    return Object.keys(step.value).every(
      (name) =>
        !Object.hasOwn(current, name) ||
        (Object.hasOwn(file.values, name) &&
          valueHash(current[name]) === file.values[name]),
    );
  }
  return false;
}

// No entry has a text this long, and looking for one takes time.
const MAX_BLOCK = 200_000;
const MAX_TRIES = 1_000;

/**
 * Where the text is that an earlier install appended for a step, as
 * `appendBlock` takes it.
 */
export function installedBlock(install, step, relative, existing) {
  const file = recordedFile(install, relative, "append");
  if (step?.action !== "append" || !file || existing === null) return undefined;
  const { sha256, length } = file;
  const text = existing.replaceAll("\r\n", "\n");
  // An older record does not say which text it was.
  if (!length || length > MAX_BLOCK) return null;
  let tries = 0;
  // A text starts at the start of a line, and ends at the end of one.
  for (let start = 0; start + length <= text.length;) {
    const end = start + length;
    if (/\S/.test(text[start]) && (text[end] ?? "\n") === "\n") {
      const block = text.slice(start, end);
      if (contentHash(block) === sha256)
        return !relative.endsWith(".toml") ||
          (isServerBlock(block) && tableEnds(text.slice(end)))
          ? { start, end }
          : null;
      if (++tries === MAX_TRIES) return null;
    }
    start = text.indexOf("\n", start) + 1;
    if (!start) break;
  }
  return null;
}

/**
 * Whether the site has nothing new for a step. Then an update leaves the file
 * alone, whatever somebody did to it, such as filling in a key.
 */
export function nothingNew(install, step, relative) {
  const file = recordedFile(install, relative, step?.action);
  if (!file) return false;
  if (step.action === "merge-json")
    return Object.entries(step.value ?? {}).every(
      ([name, value]) => file.values[name] === valueHash(value),
    );
  return file.sha256 === stepHash(step);
}

/** Whether somebody deleted a file, or took out every server merged into it. */
export function removedSince(install, step, relative, existing) {
  const file = recordedFile(install, relative, step?.action);
  if (!file) return false;
  if (existing === null) return true;
  if (step.action !== "merge-json") return false;
  try {
    const current = JSON.parse(existing)?.[file.key];
    return !Object.keys(file.values).some((name) =>
      Object.hasOwn(current ?? {}, name),
    );
  } catch {
    return false;
  }
}

/**
 * Where a recorded file is on disk, or an error when the record names a file
 * outside the locations a plan may write. The record is checked like a plan.
 */
export function resolveRecordedFile(file, scope) {
  const step = { path: file.path, globalPath: file.path, action: file.action };
  if (file.action === "merge-json") step.key = file.key;
  // The settings file is only ever merged into; resolve it as such.
  if (file.path === ".claude/settings.json" && file.action === "merge-json")
    step.key = "statusLine";
  return resolveStepTarget(step, scope);
}

/**
 * The state of one recorded file given its current text (`null` when it is
 * gone): `ok`, `changed` (edited since install) or `missing`. A merged file is
 * shared with other tools, so it is only ever `ok` or `missing`.
 */
export function recordedFileState(file, existing) {
  if (existing === null) return "missing";
  if (file.action !== "write") return "ok";
  return contentHash(existing) === file.sha256 ? "ok" : "changed";
}

const STATE_TEXT = {
  ok: "",
  changed: "  (changed since install)",
  missing: "  (missing)",
  refused: "  (not a file this command manages)",
};

/**
 * The text `heyclaude-mcp list` prints. `rows` holds one
 * `{ install, files: [{ path, state }] }` per recorded entry.
 */
export function renderInstallList(rows, { global = false } = {}) {
  if (!rows.length)
    return `Nothing is recorded as installed ${global ? "for your user" : "in this project"}.\nInstall an entry with: heyclaude-mcp install <category>/<slug> --write`;
  const lines = [];
  for (const { install, files } of rows) {
    const when = (install.updatedAt || install.installedAt).slice(0, 10);
    lines.push(
      `${install.entry} for ${install.client}${when ? `  ${when}` : ""}`,
    );
    for (const file of files)
      lines.push(`  ${file.path}${STATE_TEXT[file.state] ?? ""}`);
  }
  lines.push(
    "",
    `${rows.length} ${rows.length === 1 ? "entry" : "entries"}. Check for newer versions with: heyclaude-mcp update`,
  );
  return lines.join("\n");
}

/** The recorded installs an update covers: all of them, or the entries named. */
export function selectInstalls(record, entries = []) {
  if (!entries.length) return { installs: record.installs, unknown: [] };
  return {
    installs: record.installs.filter((item) => entries.includes(item.entry)),
    unknown: entries.filter(
      (entry) => !record.installs.some((item) => item.entry === entry),
    ),
  };
}
