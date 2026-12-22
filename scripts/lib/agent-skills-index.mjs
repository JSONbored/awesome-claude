// What `npx skills add https://heyclau.de/entry/skills/<slug>` downloads, in the
// Agent Skills discovery format:
// https://github.com/cloudflare/agent-skills-discovery-rfc
//
// The skills CLI looks for an index under the address it is given. Each packaged
// skill's page therefore has an index of its own, which lists that one skill, so
// the page address is all a reader or an agent needs. The site-wide index lists
// every packaged skill for clients that browse.

import crypto from "node:crypto";

import { parseSafeFrontmatter } from "../../packages/registry/src/frontmatter-lib.js";
import { zipFiles } from "./skill-packages.mjs";

// Clients match this exact string; it does not have to resolve.
export const DISCOVERY_SCHEMA =
  "https://schemas.agentskills.io/discovery/0.2.0/schema.json";
const INDEX_PATH = ".well-known/agent-skills/index.json";

const indexFile = (path, skills) => ({
  path,
  data: Buffer.from(
    `${JSON.stringify({ $schema: DISCOVERY_SCHEMA, skills }, null, 2)}\n`,
  ),
});

/**
 * The files that make `packages` installable from the site, as `{ path, data }`
 * relative to its root: for each package its index and the one file that index
 * names, and the index of them all.
 */
export function agentSkillFiles(packages) {
  const published = packages.map(({ slug, files }) => {
    const skillMd = files.find((file) => file.path === "SKILL.md")?.data;
    if (!skillMd) throw new Error(`content/skills/${slug}/ has no SKILL.md`);
    // SKILL.md is served as it is. A package that holds more is an archive with
    // SKILL.md at its root, as the format asks.
    const single = files.length === 1;
    const path = `entry/skills/${slug}/${single ? "SKILL.md" : "skill.zip"}`;
    const data = single ? skillMd : zipFiles(files);
    const digest = crypto.createHash("sha256").update(data).digest("hex");
    const { description } = parseSafeFrontmatter(skillMd.toString("utf8")).data;
    return {
      file: { path, data },
      skill: {
        name: slug,
        type: single ? "skill-md" : "archive",
        description: String(description).trim(),
        url: `/${path}`,
        digest: `sha256:${digest}`,
      },
    };
  });
  return [
    indexFile(
      INDEX_PATH,
      published.map(({ skill }) => skill),
    ),
    ...published.flatMap(({ file, skill }) => [
      file,
      indexFile(`entry/skills/${skill.name}/${INDEX_PATH}`, [skill]),
    ]),
  ];
}
