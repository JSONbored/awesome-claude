import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { checkSkillInstalls } from "../apps/web/scripts/skill-install-check.mjs";
import { agentSkillFiles } from "../scripts/lib/agent-skills-index.mjs";

const tempDirs: string[] = [];

/** A client build holding one packaged skill, one linked skill and their data. */
function clientDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-client-"));
  tempDirs.push(dir);
  const write = (file: string, data: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), data);
  };
  const skillMd = "---\nname: packaged\ndescription: What it does.\n---\n";
  for (const file of agentSkillFiles([
    {
      slug: "packaged",
      files: [{ path: "SKILL.md", data: Buffer.from(skillMd) }],
    },
  ])) {
    write(file.path, file.data);
  }
  const entry = (slug: string, installCommand: string) =>
    write(
      `data/entries/skills/${slug}.json`,
      JSON.stringify({ entry: { slug, installCommand } }),
    );
  entry("packaged", "npx skills add https://heyclau.de/entry/skills/packaged");
  entry("linked", "npx skills add owner/repo --skill linked");
  return { dir, write };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

describe("checkSkillInstalls", () => {
  it("counts the pages whose address installs their skill", async () => {
    expect(await checkSkillInstalls(clientDir().dir)).toBe(1);
  });

  it("refuses a page without its index, as when dot folders are not copied", async () => {
    const { dir } = clientDir();
    fs.rmSync(path.join(dir, "entry/skills/packaged/.well-known"), {
      recursive: true,
    });
    await expect(checkSkillInstalls(dir)).rejects.toThrow("ENOENT");
  });

  it("refuses a file that does not have the stated checksum", async () => {
    const { dir, write } = clientDir();
    write("entry/skills/packaged/SKILL.md", "changed");
    await expect(checkSkillInstalls(dir)).rejects.toThrow(
      "/entry/skills/packaged states another checksum",
    );
  });

  it("refuses an index that lists anything but the page's skill", async () => {
    const { dir, write } = clientDir();
    write(
      "entry/skills/packaged/.well-known/agent-skills/index.json",
      JSON.stringify({ skills: [{ name: "other" }] }),
    );
    await expect(checkSkillInstalls(dir)).rejects.toThrow(
      "does not list its skill alone",
    );
  });

  it("refuses a page that tells readers to install another page", async () => {
    const { dir, write } = clientDir();
    write(
      "data/entries/skills/renamed.json",
      JSON.stringify({
        entry: {
          slug: "renamed",
          installCommand:
            "npx skills add https://heyclau.de/entry/skills/packaged",
        },
      }),
    );
    await expect(checkSkillInstalls(dir)).rejects.toThrow(
      "/entry/skills/renamed tells readers to install another page",
    );
  });

  it("refuses a build whose pages lost their command", async () => {
    const { dir, write } = clientDir();
    write(
      "data/entries/skills/packaged.json",
      JSON.stringify({ entry: { slug: "packaged", installCommand: "" } }),
    );
    await expect(checkSkillInstalls(dir)).rejects.toThrow(
      "0 skill pages install from their address, but 1 are listed",
    );
  });

  it("refuses a build without the site-wide index", async () => {
    const { dir } = clientDir();
    fs.rmSync(path.join(dir, ".well-known"), { recursive: true });
    await expect(checkSkillInstalls(dir)).rejects.toThrow("ENOENT");
  });
});
