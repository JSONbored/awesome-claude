import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A skill page that says `npx skills add <its own address>` must ship what that command downloads: an index beside
 * the page that lists this one skill, and the file the index names, with the checksum it states. Throws on the first
 * page that does not. Returns how many pages install this way.
 */
export async function checkSkillInstalls(clientDir) {
  const entriesDir = join(clientDir, "data/entries/skills");
  let pages = 0;
  for (const file of await readdir(entriesDir)) {
    const { entry } = JSON.parse(await readFile(join(entriesDir, file), "utf8"));
    const page = `/entry/skills/${entry.slug}`;
    if (entry.installCommand !== `npx skills add https://heyclau.de${page}`) continue;
    const { skills } = JSON.parse(
      await readFile(join(clientDir, page, ".well-known/agent-skills/index.json"), "utf8"),
    );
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
  if (!pages) throw new Error("No skill page installs from its own address");
  return pages;
}
