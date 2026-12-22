import crypto from "node:crypto";
import { describe, expect, it } from "vitest";

import { agentSkillFiles } from "../scripts/lib/agent-skills-index.mjs";

const skillMd = (name: string, description: string) =>
  Buffer.from(
    `---\nname: ${name}\ndescription: "${description}"\n---\n\nDo the thing.\n`,
  );

const alpha = {
  slug: "alpha",
  files: [{ path: "SKILL.md", data: skillMd("alpha", "Does alpha. ") }],
};
const beta = {
  slug: "beta",
  files: [
    { path: "SKILL.md", data: skillMd("beta", "Does beta.") },
    { path: "references/guide.md", data: Buffer.from("Guide.\n") },
  ],
};

const published = new Map(
  agentSkillFiles([alpha, beta]).map((file) => [file.path, file.data]),
);
const index = (path: string) =>
  JSON.parse(String(published.get(path))) as {
    $schema: string;
    skills: {
      name: string;
      type: string;
      description: string;
      url: string;
      digest: string;
    }[];
  };
const sha256 = (data: Buffer) =>
  `sha256:${crypto.createHash("sha256").update(data).digest("hex")}`;

// The rules of https://github.com/cloudflare/agent-skills-discovery-rfc that
// `npx skills add` enforces; an index or a skill that breaks one is ignored.
describe("agentSkillFiles", () => {
  it("publishes one index per skill page and one for the site", () => {
    expect([...published.keys()]).toEqual([
      ".well-known/agent-skills/index.json",
      "downloads/skills/alpha/SKILL.md",
      "entry/skills/alpha/.well-known/agent-skills/index.json",
      "downloads/skills/beta/skill.zip",
      "entry/skills/beta/.well-known/agent-skills/index.json",
    ]);
  });

  it("serves a skill that is one file as it is", () => {
    const page = index(
      "entry/skills/alpha/.well-known/agent-skills/index.json",
    );
    expect(page).toEqual({
      $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
      skills: [
        {
          name: "alpha",
          type: "skill-md",
          description: "Does alpha.",
          url: "/downloads/skills/alpha/SKILL.md",
          digest: sha256(alpha.files[0].data),
        },
      ],
    });
    expect(published.get("downloads/skills/alpha/SKILL.md")).toEqual(
      alpha.files[0].data,
    );
  });

  it("serves a skill with more files as an archive with SKILL.md at its root", () => {
    const [skill] = index(
      "entry/skills/beta/.well-known/agent-skills/index.json",
    ).skills;
    const archive = published.get("downloads/skills/beta/skill.zip")!;
    expect(skill).toMatchObject({
      name: "beta",
      type: "archive",
      url: "/downloads/skills/beta/skill.zip",
      digest: sha256(archive),
    });
    // The first local file header: its name follows the 30-byte header.
    expect(archive.toString("utf8", 30, 38)).toBe("SKILL.md");
  });

  it("lists every skill in the site index, as its page does", () => {
    const site = index(".well-known/agent-skills/index.json");
    expect(site.skills).toEqual(
      ["alpha", "beta"].map(
        (slug) =>
          index(`entry/skills/${slug}/.well-known/agent-skills/index.json`)
            .skills[0],
      ),
    );
  });
});
