import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  readSkillPackages,
  skillPackageProblems,
  skillPackageZip,
} from "../scripts/lib/skill-packages.mjs";

const tempDirs: string[] = [];

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-skills-"));
  tempDirs.push(dir);
  return dir;
}

const skillMd = (name = "example", description = "What it does.") =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\nDo the thing.\n`;

const skill = (
  files: Record<string, string | Buffer> = { "SKILL.md": skillMd() },
  slug = "example",
) => ({
  slug,
  files: Object.entries(files).map(([name, data]) => ({
    path: name,
    data: Buffer.from(data),
  })),
});

afterEach(() => {
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

describe("readSkillPackages", () => {
  it("reads each folder with its files in path order and ignores entries", () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, "beta/references"), { recursive: true });
    fs.mkdirSync(path.join(dir, "alpha"));
    fs.writeFileSync(path.join(dir, "alpha.mdx"), "---\ntitle: Alpha\n---\n");
    fs.writeFileSync(path.join(dir, "alpha/SKILL.md"), skillMd("alpha"));
    fs.writeFileSync(path.join(dir, "beta/references/guide.md"), "Guide.\n");
    fs.writeFileSync(path.join(dir, "beta/SKILL.md"), skillMd("beta"));

    const packages = readSkillPackages(dir);
    expect(packages.map((item) => item.slug)).toEqual(["alpha", "beta"]);
    expect(packages[1].files.map((file) => file.path)).toEqual([
      "SKILL.md",
      "references/guide.md",
    ]);
    expect(String(packages[1].files[1].data)).toBe("Guide.\n");
    expect(readSkillPackages(path.join(dir, "missing"))).toEqual([]);
  });

  it("refuses a link, which could publish a file from outside the package", () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, "alpha"));
    fs.writeFileSync(path.join(dir, "secret.txt"), "secret");
    fs.symlinkSync("../secret.txt", path.join(dir, "alpha/SKILL.md"));
    expect(() => readSkillPackages(dir)).toThrow("is not a regular file");
  });
});

describe("skillPackageProblems", () => {
  it("accepts SKILL.md with the folders and metadata a skill may hold", () => {
    expect(
      skillPackageProblems(
        skill({
          "SKILL.md": skillMd(),
          "agents/openai.yaml": "interface: {}\n",
          "assets/logo.svg": "<svg/>",
          "references/guide.md": "Guide.\n",
          "scripts/run.py": "print('hi')\n",
        }),
      ),
    ).toEqual([]);
  });

  it("names every problem", () => {
    expect(skillPackageProblems(skill({ "notes.md": "x" }))).toEqual([
      "unexpected Agent Skill file (notes.md)",
      "the package has no SKILL.md",
    ]);
    expect(
      skillPackageProblems(
        skill({ "SKILL.md": skillMd(), "references/é.md": "x" }),
      ),
    ).toEqual(["unexpected Agent Skill file (references/é.md)"]);
    expect(
      skillPackageProblems(skill({ "SKILL.md": skillMd("other", "") })),
    ).toEqual([
      'SKILL.md is named "other", not example',
      "SKILL.md frontmatter missing description",
    ]);
    expect(
      skillPackageProblems(skill({ "SKILL.md": skillMd("2048") }, "2048")),
    ).toEqual(["SKILL.md is named 2048, not 2048"]);
    expect(
      skillPackageProblems(
        skill({ "SKILL.md": skillMd("example", "x".repeat(1025)) }),
      ),
    ).toEqual(["SKILL.md description exceeds 1024 characters"]);
    expect(
      skillPackageProblems(
        skill({ "SKILL.md": skillMd("Bad--name") }, "Bad--name"),
      ),
    ).toEqual(["the folder name is not a valid skill name"]);
    expect(
      skillPackageProblems(
        skill({
          "SKILL.md": skillMd(),
          "assets/big.bin": Buffer.alloc(5 * 1024 * 1024 + 1),
        }),
      ),
    ).toEqual(["package exceeds 5MB limit (5120KB)"]);
    expect(
      skillPackageProblems(skill({ "SKILL.md": "---\nname: [\n---\n" }))[0],
    ).toContain("SKILL.md frontmatter is invalid");
  });
});

describe("skillPackageZip", () => {
  it("writes one folder that unzip reads back byte for byte", () => {
    const dir = tempDir();
    const archive = path.join(dir, "example.zip");
    const item = skill({
      "SKILL.md": skillMd("example", "Überprüft Dateien."),
      "references/leer.md": "",
    });
    fs.writeFileSync(archive, skillPackageZip(item));

    const unzip = (...args: string[]) =>
      execFileSync("unzip", args, { encoding: "utf8" });
    expect(() => unzip("-tq", archive)).not.toThrow();
    expect(unzip("-Z1", archive).trim().split("\n")).toEqual([
      "example/SKILL.md",
      "example/references/leer.md",
    ]);
    expect(unzip("-p", archive, "example/SKILL.md")).toBe(
      String(item.files[0].data),
    );
  });

  it("gives the same bytes on every build and new bytes for a changed file", () => {
    const zip = (text: string) => skillPackageZip(skill({ "SKILL.md": text }));
    expect(zip(skillMd()).equals(zip(skillMd()))).toBe(true);
    expect(zip(skillMd()).equals(zip(`${skillMd()}More.\n`))).toBe(false);
  });
});
