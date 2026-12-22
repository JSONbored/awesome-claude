// What every part of the check needs: reading files, looking up programs, and
// a place for what it finds.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { secretParts } from "./keys.mjs";
import { parseJson, parseToml } from "./parse.mjs";

export const isTable = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
export const entriesOf = (value) =>
  isTable(value) ? Object.entries(value) : [];
export const listOf = (value) => (Array.isArray(value) ? value : []);
export const textsIn = (value) =>
  listOf(value).filter((item) => typeof item === "string");

export function createContext({ home, env, platform }, root) {
  const windows = platform === "win32";
  const findings = [];
  const secrets = [];
  const skipped = new Set();
  const loaded = new Map();

  /** A path as the user knows it: inside the project, or below ~. */
  const show = (somewhere) => {
    const file = path.normalize(somewhere);
    for (const [folder, name] of [
      [root, ""],
      [home, "~/"],
    ])
      if (file.startsWith(folder + path.sep))
        return name + path.relative(folder, file).replaceAll("\\", "/");
    return file;
  };

  /**
   * Adds a finding. `setting` says which setting it is about, or a sentence of
   * ours. `detail` is for a part of a command or an address, which can hold a
   * key.
   */
  const report = (id, file, name, { setting, detail } = {}) =>
    findings.push({ id, file: show(file), name, setting, detail });

  /** Runs one part of the check. A part that fails does not end the others. */
  const attempt = (file, part) => {
    try {
      return part();
    } catch {
      skipped.add(show(file));
      return undefined;
    }
  };

  /** A path that starts with the home folder, or `/c/...` of Git Bash. */
  const atHome = (file) => {
    const own = file.replace(/^(?:~|\$HOME|\$\{HOME\})(?=[\\/])/, () => home);
    return windows ? own.replace(/^\/([a-z])\//i, "$1:/") : own;
  };

  const read = (file) => {
    try {
      return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    } catch {
      return "";
    }
  };

  const parse = (file, strict) => {
    const text = read(file);
    if (!text.trim()) return {};
    try {
      const settings = file.endsWith(".toml")
        ? parseToml(text)
        : strict
          ? JSON.parse(text)
          : parseJson(text);
      return isTable(settings) ? settings : {};
    } catch (error) {
      const position = /position (\d+)/.exec(error.message)?.[1];
      const line = position
        ? `line ${text.slice(0, position).split("\n").length}`
        : /^line \d+$/.exec(error.message)?.[0];
      report("unreadable-file", file, "the whole file", { setting: line });
      return {};
    }
  };
  /** A settings file as an object. One that its app cannot read is reported. */
  const load = (file, strict = false) => {
    if (!loaded.has(file)) loaded.set(file, parse(file, strict));
    return loaded.get(file);
  };

  const isFile = (file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      // A program of the Microsoft Store is a link that only Windows can follow.
      return windows && isStoreLink(file);
    }
  };
  const isStoreLink = (file) => {
    try {
      return /WindowsApps/i.test(file) && Boolean(fs.lstatSync(file));
    } catch {
      return false;
    }
  };
  const endings = windows
    ? ["", ...(env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";")]
    : [""];
  const folders = (env.PATH ?? env.Path ?? "")
    .split(windows ? ";" : ":")
    .filter((folder) => path.isAbsolute(folder));
  /** The file of a program, as the app finds it from `folder`. */
  const find = (program, folder = root) =>
    (/[\\/]/.test(program)
      ? [path.resolve(folder, program)]
      : folders.map((one) => path.join(one, program))
    )
      .flatMap((file) => endings.map((ending) => file + ending))
      .find(isFile);

  /** The finding for a key in this file: who else can get to see it. */
  const seenBy = (place) => {
    const program = place.scope === "project" && find("git");
    if (!program) return "key-in-file";
    // Git by its full path, away from the project: on Windows, a program there
    // would go first. And nothing that the project's own settings name.
    const git = (...args) => {
      try {
        execFileSync(
          program,
          [
            ...["-c", "core.fsmonitor=false"],
            ...["-C", path.dirname(place.file)],
            ...args,
          ],
          { stdio: "ignore", timeout: 5000, cwd: home },
        );
        return true;
      } catch {
        return false;
      }
    };
    if (git("ls-files", "--error-unmatch", "--", place.file))
      return "key-in-git";
    return git("rev-parse", "--is-inside-work-tree") &&
      !git("check-ignore", "-q", "--", place.file)
      ? "key-not-ignored"
      : "key-in-file";
  };

  const keyFindings = new Map();
  const keyFinding = (place) => {
    if (!keyFindings.has(place.file))
      keyFindings.set(place.file, seenBy(place));
    return keyFindings.get(place.file);
  };

  /** Reports keys and placeholders, one line for each setting. */
  const reportKeys = (place, name, found, { off = false } = {}) => {
    const seen = new Set();
    for (const { where, verdict, value } of found) {
      if (verdict !== "placeholder") secrets.push(...secretParts(value));
      if (verdict === "hide" || seen.has(where)) continue;
      if (verdict === "placeholder" && off) continue;
      seen.add(where);
      const id = { placeholder: "not-filled-in", maybe: "random-address" };
      const own = id[verdict] ?? keyFinding(place);
      report(own, place.file, name, { setting: where });
    }
  };

  return {
    atHome,
    attempt,
    env,
    find,
    findings,
    foundSettings: () =>
      [...loaded.values()].some((one) => entriesOf(one).length),
    load,
    read,
    report,
    reportKeys,
    secrets,
    show,
    skipped,
    windows,
  };
}
