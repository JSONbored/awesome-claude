// First-party skill packages. Each one is a folder, content/skills/<slug>/, that
// holds SKILL.md and the files it refers to, so a package is reviewed and edited
// as text. The build zips every folder to /downloads/skills/<slug>.zip.

import fs from "node:fs";
import path from "node:path";
import { crc32 } from "node:zlib";

import { parseSafeFrontmatter } from "../../packages/registry/src/frontmatter-lib.js";

const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
const MAX_DESCRIPTION_LENGTH = 1024;
// The name rule of the Agent Skills format: https://agentskills.io/specification
const SKILL_NAME = /^(?!.*--)[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const PACKAGE_FILE =
  /^(?:SKILL\.md|agents\/openai\.yaml|(?:scripts|references|assets)\/[\w./-]+)$/;

const byPath = (left, right) =>
  left.path < right.path ? -1 : left.path > right.path ? 1 : 0;

function readFolder(dir, prefix = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const name = `${prefix}${item.name}`;
    const target = path.join(dir, item.name);
    if (item.isDirectory()) return readFolder(target, `${name}/`);
    // A link could publish a file from outside the package.
    if (!item.isFile()) throw new Error(`${target} is not a regular file`);
    return [{ path: name, data: fs.readFileSync(target) }];
  });
}

/** Every file under `dir` as `{ path, data }`, in the same order everywhere. */
export function readFiles(dir) {
  return readFolder(dir).sort(byPath);
}

/** Every package folder under `skillsDir` as `{ slug, files }`, in slug order. */
export function readSkillPackages(skillsDir) {
  if (!fs.existsSync(skillsDir)) return [];
  return fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort()
    .map((slug) => ({
      slug,
      files: readFiles(path.join(skillsDir, slug)),
    }));
}

/** What keeps a package from being published, as messages; empty when it is fine. */
export function skillPackageProblems({ slug, files }) {
  const problems = [];
  if (!SKILL_NAME.test(slug))
    problems.push("the folder name is not a valid skill name");
  for (const file of files)
    if (!PACKAGE_FILE.test(file.path))
      problems.push(`unexpected Agent Skill file (${file.path})`);
  const bytes = files.reduce((total, file) => total + file.data.length, 0);
  if (bytes > MAX_PACKAGE_BYTES)
    problems.push(`package exceeds 5MB limit (${Math.round(bytes / 1024)}KB)`);

  const skill = files.find((file) => file.path === "SKILL.md");
  if (!skill) return [...problems, "the package has no SKILL.md"];
  let data = {};
  try {
    data = parseSafeFrontmatter(skill.data.toString("utf8")).data ?? {};
  } catch (error) {
    return [...problems, `SKILL.md frontmatter is invalid (${error.message})`];
  }
  const name = data.name ?? "";
  const description = String(data.description ?? "").trim();
  if (name !== slug)
    problems.push(`SKILL.md is named ${JSON.stringify(name)}, not ${slug}`);
  if (!description) problems.push("SKILL.md frontmatter missing description");
  if (description.length > MAX_DESCRIPTION_LENGTH)
    problems.push(
      `SKILL.md description exceeds ${MAX_DESCRIPTION_LENGTH} characters`,
    );
  return problems;
}

/**
 * A ZIP of `files` (`{ path, data }`) with the same bytes on every build, so a
 * package's checksum changes only when its files do: entries are stored, not
 * compressed, and carry one fixed date and mode.
 */
export function zipFiles(files) {
  const UNIX_ZIP_2_0 = (3 << 8) | 20;
  const UTF8_NAMES = 0x0800;
  const JANUARY_1_1980 = (1 << 5) | 1;
  const REGULAR_FILE_0644 = 0o100644 * 0x10000;
  const local = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    // The fields both headers share, from "version needed" to "extra length".
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(UTF8_NAMES, 2);
    shared.writeUInt16LE(JANUARY_1_1980, 8);
    shared.writeUInt32LE(crc32(file.data), 10);
    shared.writeUInt32LE(file.data.length, 14);
    shared.writeUInt32LE(file.data.length, 18);
    shared.writeUInt16LE(name.length, 22);

    const localSignature = Buffer.alloc(4);
    localSignature.writeUInt32LE(0x04034b50, 0);
    local.push(localSignature, shared, name, file.data);

    const centralSignature = Buffer.alloc(6);
    centralSignature.writeUInt32LE(0x02014b50, 0);
    centralSignature.writeUInt16LE(UNIX_ZIP_2_0, 4);
    const placement = Buffer.alloc(14);
    placement.writeUInt32LE(REGULAR_FILE_0644, 6);
    placement.writeUInt32LE(offset, 10);
    central.push(centralSignature, shared, placement, name);

    offset += 4 + shared.length + name.length + file.data.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

/** The package people download: one folder, named after the skill. */
export function skillPackageZip({ slug, files }) {
  return zipFiles(
    files.map((file) => ({ ...file, path: `${slug}/${file.path}` })),
  );
}
