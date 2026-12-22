import fs from "node:fs";

import { describe, expect, it } from "vitest";

import {
  FOLDER_LICENSES,
  REPO_LICENSE_NOTES,
  REPO_LICENSES,
} from "@/data/repo-licenses";
import { listsRepoItself } from "@heyclaude/registry/entry-source";

import { folderLicense, repoLicenseLabel } from "@/lib/repo-license-lib";

describe("repoLicenseLabel", () => {
  const label = (license: string | undefined, repo = "n8n-io/n8n") =>
    repoLicenseLabel({ url: `https://github.com/${repo}`, license });

  it("uses the license GitHub names, also over a curated one", () => {
    expect(label("Apache-2.0", "owner/repo")).toBe("Apache-2.0");
    expect(label("MIT")).toBe("MIT");
  });

  it("uses what the repository states when GitHub cannot name a license", () => {
    expect(label("NOASSERTION")).toMatch(/^Sustainable Use License/);
    expect(label("NONE", "Unleash/unleash-mcp")).toBe("MIT");
    expect(label("NOASSERTION", "owner/repo")).toBe(
      "custom, see the repository",
    );
    expect(label("NONE", "owner/repo")).toBe("no license file");
  });

  it("adds what a named license leaves out", () => {
    expect(label("Apache-2.0", "maxbaluev/accreted-intelligence")).toBe(
      "Apache-2.0, the engine binary it installs is proprietary",
    );
  });

  it("says nothing before the license is known", () => {
    expect(label(undefined)).toBeUndefined();
    expect(repoLicenseLabel(undefined)).toBeUndefined();
  });

  it("keeps curated keys in the form the lookup uses", () => {
    for (const list of [REPO_LICENSES, REPO_LICENSE_NOTES]) {
      const keys = Object.keys(list);
      expect(keys).toEqual([...keys].sort());
      for (const key of keys)
        expect(key).toMatch(/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/);
    }
  });

  it("knows the entries that are a folder with a license of its own", () => {
    expect(
      folderLicense({ category: "plugins", slug: "claude-security" }),
    ).toEqual({
      folder: "anthropics/claude-plugins-official/plugins/claude-security",
      license: "proprietary, see its LICENSE file",
    });
    expect(
      folderLicense({ category: "plugins", slug: "hookify" }),
    ).toBeUndefined();
    for (const [key, { folder }] of Object.entries(FOLDER_LICENSES)) {
      const page = new URL(`../content/${key}.mdx`, import.meta.url);
      const [owner, repo, ...path] = folder.split("/");
      expect(fs.readFileSync(page, "utf8")).toContain(
        `repoUrl: "https://github.com/${owner}/${repo}/tree/HEAD/${path.join("/")}"`,
      );
    }
  });
});

describe("listsRepoItself", () => {
  const repoStats = { url: "https://github.com/Owner/Repo" };

  it("holds for an MCP entry and for a skill installed from the repository", () => {
    expect(listsRepoItself({ category: "mcp", repoStats })).toBe(true);
    const installCommand = "npx skills add owner/repo --skill demo";
    expect(
      listsRepoItself({ category: "skills", installCommand, repoStats }),
    ).toBe(true);
  });

  it("does not hold for a repository an entry only refers to", () => {
    expect(listsRepoItself({ category: "skills", repoStats })).toBe(false);
    const installCommand = "npx skills add someone/else";
    expect(
      listsRepoItself({ category: "skills", installCommand, repoStats }),
    ).toBe(false);
    const download =
      "curl -L https://github.com/owner/repo/archive/refs/tags/v1.zip -o spec.zip";
    expect(
      listsRepoItself({
        category: "skills",
        installCommand: download,
        repoStats,
      }),
    ).toBe(false);
    expect(
      listsRepoItself({
        category: "hooks",
        installCommand: "npx owner/repo",
        repoStats,
      }),
    ).toBe(false);
  });
});
