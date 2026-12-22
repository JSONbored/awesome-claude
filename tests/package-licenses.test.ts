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
    [{ licenses: [{ type: "MIT" }, { type: "GPL-2.0" }] }, "MIT, GPL-2.0"],
    [{ licenses: ["MIT", { url: "https://example.com" }] }, "MIT"],
    [
      { license: "(MIT OR ISC) AND (BSD-3-Clause OR 0BSD)" },
      "(MIT or ISC) and (BSD-3-Clause or 0BSD)",
    ],
    // The package can still ship a license file, so this does not say "none".
    [{ license: null }, undefined],
    [{}, undefined],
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
    [
      { license: "MIT OR Apache-2.0", classifiers: classifiers("MIT License") },
      "MIT or Apache-2.0",
    ],
    [
      {
        classifiers: classifiers(
          "OSI Approved :: MIT License",
          "OSI Approved :: Apache Software License",
        ),
      },
      "MIT, Apache-2.0",
    ],
    [
      { license: "MIT License (Non-Commercial)\n\nCopyright (c) 2025" },
      "custom, see the license text in the package",
    ],
    [{ license: "x".repeat(200) }, undefined],
    [{ license: "", classifiers: [] }, undefined],
  ])("reads %j", (info, expected) => {
    expect(pypiLicense(info)).toBe(expected);
  });
});

describe("entryPackageLicenses", () => {
  const entry = (repoUrl?: string, slug = "acme-mcp-server") => ({
    category: "mcp",
    slug,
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
    // The project moved to another owner, or one side names no repository and the names match.
    expect(entryPackageLicenses(linked, file("old-acme/tools"))).toEqual(
      stated,
    );
    expect(entryPackageLicenses(linked, file())).toEqual(stated);
    expect(entryPackageLicenses(entry(), file("acme/server"))).toEqual(stated);
    // A short name matches only as a whole word.
    const short = (repoUrl: string) =>
      entryPackageLicenses(
        {
          category: "mcp",
          slug: "chat-server",
          repoUrl,
          configSnippet: '{ "command": "uvx", "args": ["wa-mcp-server"] }',
        },
        new Map([["pypi:wa-mcp-server", { license: "MIT" }]]),
      );
    expect(short("https://github.com/owner/wa-mcp")).toHaveLength(1);
    expect(short("https://github.com/owner/waterfall")).toEqual([]);
  });

  it("states what the license file says when the manifest points to it", () => {
    const official = {
      category: "mcp",
      slug: "memory-mcp-server",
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
    // A setup guide whose config shows someone else's server.
    const guide = entry(undefined, "desktop-mcp-setup");
    expect(entryPackageLicenses(guide, file("acme/server"))).toEqual([]);
    expect(entryPackageLicenses(guide, file())).toEqual([]);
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
    const order = [
      "run: pnpm install --frozen-lockfile",
      'node scripts/fetch-package-licenses.mjs "$RUNNER_TEMP/package-licenses.json"',
      "PACKAGE_LICENSES_FILE: ${{ runner.temp }}/package-licenses.json",
      "run: pnpm --filter web build",
    ].map((step) => workflow.indexOf(step));
    expect(order).not.toContain(-1);
    const build = fs.readFileSync(
      path.join(repoRoot, "scripts/build-content-index.mjs"),
      "utf8",
    );
    expect(build).toMatch(
      /const licenses = entryPackageLicenses\(entry, packageLicenses\);\s+if \(licenses\.length\) entry\.packageLicenses = licenses;/,
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
