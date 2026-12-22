import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const INDEX = ".well-known/agent-skills/index.json";

/**
 * A skill page that says `npx skills add <its own address>` must ship what that command downloads: an index beside
 * the page that lists this one skill, and the file the index names, with the checksum it states. The site-wide index
 * must list as many skills as there are such pages. Throws when either is wrong. Returns the number of pages.
 */
export async function checkSkillInstalls(clientDir) {
  const readIndex = async (folder) =>
    JSON.parse(await readFile(join(clientDir, folder, INDEX), "utf8")).skills;
  const entriesDir = join(clientDir, "data/entries/skills");
  let pages = 0;
  for (const file of await readdir(entriesDir)) {
    const { entry } = JSON.parse(await readFile(join(entriesDir, file), "utf8"));
    const page = `/entry/skills/${entry.slug}`;
    const command = entry.installCommand ?? "";
    if (command !== `npx skills add https://heyclau.de${page}`) {
      if (command.toLowerCase().includes("heyclau.de/entry/skills/")) {
        throw new Error(`${page} tells readers to install another page: ${command}`);
      }
      continue;
    }
    const skills = await readIndex(page);
    if (skills.length !== 1 || skills[0].name !== entry.slug) {
      throw new Error(`${page} has an index that does not list its skill alone`);
    }
    const artifact = await readFile(join(clientDir, skills[0].url));
    const digest = `sha256:${createHash("sha256").update(artifact).digest("hex")}`;
    if (skills[0].digest !== digest) {
      throw new Error(`${page} states another checksum than ${skills[0].url} has`);
    }
    pages += 1;
  }
  const listed = (await readIndex("")).length;
  if (!pages || pages !== listed) {
    throw new Error(`${pages} skill pages install from their address, but ${listed} are listed`);
  }
  return pages;
}
