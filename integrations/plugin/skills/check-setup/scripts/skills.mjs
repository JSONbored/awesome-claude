// Checks the skills of every app.

import fs from "node:fs";
import path from "node:path";

const isFolder = (file) =>
  Boolean(fs.statSync(file, { throwIfNoEntry: false })?.isDirectory());
const has = (folder, file) => fs.existsSync(path.join(folder, file));
const isPlugin = (folder) =>
  has(folder, ".claude-plugin/plugin.json") || has(folder, "plugin.json");

/** The folders with a SKILL.md, from `folder` on down. */
function skillsBelow(folder, depth = 3) {
  if (has(folder, "SKILL.md")) return [folder];
  if (!depth) return [];
  return fs
    .readdirSync(folder)
    .filter((name) => !name.startsWith(".") && name !== "node_modules")
    .map((name) => path.join(folder, name))
    .filter(isFolder)
    .flatMap((inner) => skillsBelow(inner, depth - 1));
}

export function checkSkills(at, { attempt, read, report }) {
  const rows = [];
  const checkFolder = ({ app, scope, file: folder }, name) => {
    const own = path.join(folder, name);
    if (!fs.existsSync(own)) return report("skill-link-broken", own, name);
    if (!isFolder(own)) return undefined;
    if (isPlugin(own) && !has(own, "SKILL.md")) return undefined;
    const found = skillsBelow(own);
    if (!found.length) return report("skill-empty", own, name);
    // Codex and Cursor also look into inner folders, Claude Code does not.
    if (app === "Claude Code" && found[0] !== own)
      return report("skill-too-deep", own, name, {
        setting: `${found.length} inside`,
      });
    for (const skill of found) {
      const text = read(path.join(skill, "SKILL.md"));
      const header = /^---\r?\n(.*?)\r?\n---/s.exec(text)?.[1] ?? "";
      const shown = path.relative(folder, skill).replaceAll("\\", "/");
      if (!/^description:\s*\S/m.test(header))
        report("skill-no-description", skill, shown);
      const named = /^name:\s*["']?([\w-]+)/m.exec(header)?.[1];
      rows.push({
        app,
        scope,
        name: shown,
        called: named ?? path.basename(skill),
        folder: skill,
        real: fs.realpathSync(skill),
      });
    }
    return undefined;
  };
  for (const place of at.skills) {
    if (!isFolder(place.file)) continue;
    const names = attempt(place.file, () => fs.readdirSync(place.file)) ?? [];
    // A name such as _shared is for files that several skills use.
    for (const name of names.filter((one) => !/^[._]/.test(one)))
      attempt(place.file, () => checkFolder(place, name));
  }

  const groups = new Map();
  for (const row of rows) {
    const key = `${row.app}\0${row.called}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) {
    const other = group.find(({ real }) => real !== group[0].real);
    if (other)
      report("skill-twice", other.folder, other.called, { setting: other.app });
  }
  return rows.map(({ app, scope, name }) => ({ app, scope, name }));
}
