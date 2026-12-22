import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  entryPackageLicenses,
  githubRepoOf,
  npmLicense,
  packagesFromLicensesFile,
  pypiLicense,
} from "../scripts/lib/package-licenses.mjs";
import { repoRoot } from "./helpers/registry-fixtures";

describe("npmLicense", () => {
  it.each([
    [{ license: "MIT" }, "MIT"],
    [{ license: "(MIT OR Apache-2.0)" }, "MIT or Apache-2.0"],
    [{ license: { type: "ISC" } }, "ISC"],
    [{ licenses: [{ type: "BSD-3-Clause" }] }, "BSD-3-Clause"],
    [{ license: "Unlicense" }, "Unlicense"],
    [{ license: "UNLICENSED" }, "proprietary"],
    [
      { license: "SEE LICENSE IN LICENSE" },
      "custom, see the license file in the package",
    ],
    [{ license: null }, "none stated"],
    [{}, "none stated"],
  ])("reads %j", (manifest, expected) => {
    expect(npmLicense(manifest)).toBe(expected);
  });
});

describe("pypiLicense", () => {
  const classifiers = (...names: string[]) =>
    names.map((name) => `License :: ${name}`);
  it.each([
    [
      { license_expression: "MIT AND AGPL-3.0-or-later" },
      "MIT and AGPL-3.0-or-later",
    ],
    [{ license_expression: "LicenseRef-Dual-1" }, "custom license (Dual-1)"],
    [{ license: "GPL-3.0-only" }, "GPL-3.0-only"],
    [{ license: "The MIT License" }, "MIT"],
    [
      {
        license: "BSD 3-Clause License\n\nCopyright (c) 2025",
        classifiers: classifiers("OSI Approved :: BSD License"),
      },
      "BSD-3-Clause",
    ],
    [
      {
        classifiers: classifiers("OSI Approved", "OSI Approved :: MIT License"),
      },
      "MIT",
    ],
    [{ classifiers: classifiers("Other/Proprietary License") }, "proprietary"],
    [
      { classifiers: classifiers("OSI Approved :: BSD License") },
      "BSD License",
    ],
    [{ license: "x".repeat(200) }, "none stated"],
    [{ license: "", classifiers: [] }, "none stated"],
  ])("reads %j", (info, expected) => {
    expect(pypiLicense(info)).toBe(expected);
  });
});

describe("entryPackageLicenses", () => {
  const entry = (repoUrl?: string) => ({
    category: "mcp",
    repoUrl,
    configSnippet: '{ "command": "npx", "args": ["-y", "@acme/server"] }',
  });
  const file = (repo?: string) =>
    packagesFromLicensesFile({
      schemaVersion: 1,
      packages: { "npm:@acme/server": { license: "ISC", repo } },
    });
  const stated = [{ registry: "npm", name: "@acme/server", license: "ISC" }];

  it("states a package that belongs to the linked project", () => {
    const linked = entry("https://github.com/Acme/tools");
    expect(entryPackageLicenses(linked, file("acme/server"))).toEqual(stated);
    // The project moved to another owner, or one side names no repository.
    expect(entryPackageLicenses(linked, file("old-acme/tools"))).toEqual(
      stated,
    );
    expect(entryPackageLicenses(linked, file())).toEqual(stated);
    expect(entryPackageLicenses(entry(), file("acme/server"))).toEqual(stated);
  });

  it("states what the license file says when the manifest points to it", () => {
    const official = {
      category: "mcp",
      installCommand: "npx -y @modelcontextprotocol/server-memory",
    };
    const license = (stated: string) =>
      entryPackageLicenses(
        official,
        new Map([
          ["npm:@modelcontextprotocol/server-memory", { license: stated }],
        ]),
      )[0].license;
    expect(license(npmLicense({ license: "SEE LICENSE IN LICENSE" }))).toBe(
      "Apache-2.0, with some older contributions still under MIT and documentation under CC-BY-4.0",
    );
    expect(license("MIT")).toBe("MIT");
  });

  it("leaves out another project's package and one it does not know", () => {
    const linked = entry("https://github.com/acme/proxy");
    expect(entryPackageLicenses(linked, file("other/server"))).toEqual([]);
    expect(entryPackageLicenses(linked, new Map())).toEqual([]);
  });

  it("reads repository links in every form and ignores a file of another shape", () => {
    for (const url of [
      "git+https://github.com/Acme/Server.git",
      "git@github.com:acme/server.git",
      "https://github.com/acme/server/tree/main/packages/x",
    ]) {
      expect(githubRepoOf(url), url).toBe("acme/server");
    }
    expect(githubRepoOf("https://gitlab.com/acme/server")).toBeUndefined();
    expect(packagesFromLicensesFile(null).size).toBe(0);
    expect(
      packagesFromLicensesFile({ schemaVersion: 2, packages: {} }).size,
    ).toBe(0);
  });
});

describe("deploy wiring", () => {
  it("fetches the licenses and hands the same file to the build", () => {
    const workflow = fs.readFileSync(
      path.join(repoRoot, ".github/workflows/web-deploy.yml"),
      "utf8",
    );
    expect(workflow).toContain(
      'node scripts/fetch-package-licenses.mjs "$RUNNER_TEMP/package-licenses.json"',
    );
    expect(workflow).toContain(
      "PACKAGE_LICENSES_FILE: ${{ runner.temp }}/package-licenses.json",
    );
  });
});
