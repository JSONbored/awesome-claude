import { describe, expect, it } from "vitest";

import {
  entryLicenses,
  licenseAnswer,
  licenseSummary,
  type EntryLicenseSource,
} from "@/lib/entry-license-lib";

const local = '{ "command": "npx", "args": ["-y", "@acme/server"] }';
const hosted = '{ "type": "http", "url": "https://example.com/mcp" }';
const entry = (over: Partial<EntryLicenseSource> = {}): EntryLicenseSource => ({
  category: "mcp",
  configSnippet: local,
  repoStats: {
    url: "https://github.com/acme/server",
    repository: "acme/server",
    license: "MIT",
  },
  packageLicenses: [{ registry: "npm", name: "@acme/server", license: "ISC" }],
  ...over,
});

describe("entry licenses", () => {
  it("names both when the package and its repository differ", () => {
    expect(licenseSummary(entry())).toBe(
      "npm package license: ISC · source repo license: MIT",
    );
    expect(licenseAnswer(entry())).toBe(
      "npm package @acme/server: ISC. Source repo acme/server: MIT.",
    );
  });

  it("shortens the header, not the answer, when they agree", () => {
    const agreeing = entry({
      packageLicenses: [
        { registry: "pypi", name: "acme", license: "GPL-3.0-only" },
      ],
      repoStats: { ...entry().repoStats, license: "GPL-3.0" },
    });
    expect(licenseSummary(agreeing)).toBe("license: GPL-3.0-only");
    expect(licenseAnswer(agreeing)).toBe(
      "PyPI package acme: GPL-3.0-only. Source repo acme/server: GPL-3.0.",
    );
  });

  it("says what a single license covers", () => {
    const repoOnly = entry({ packageLicenses: undefined });
    expect(licenseSummary(repoOnly)).toBe("source repo license: MIT");
    expect(licenseAnswer(repoOnly)).toBe("Source repo acme/server: MIT.");
    expect(licenseSummary(entry({ repoStats: undefined }))).toBe(
      "npm package license: ISC",
    );
  });

  it("does not stretch a repository's license to a hosted service", () => {
    const service = entry({ configSnippet: hosted });
    expect(entryLicenses(service).map((item) => item.covers)).toEqual([
      "source repo",
    ]);
    // The header has no room to say what the license leaves out.
    expect(licenseSummary(service)).toBeUndefined();
    expect(licenseAnswer(service)).toBe(
      "Source repo acme/server: MIT. The server itself runs as a hosted service, which this does not cover.",
    );
  });

  it("names the repository only, also for a link into it", () => {
    const url = "https://github.com/Acme/Server/tree/main/packages/mcp";
    const nested = entry({
      packageLicenses: undefined,
      repoStats: { url, repository: "Acme/Server/tree/main", license: "MIT" },
    });
    expect(licenseAnswer(nested)).toBe("Source repo Acme/Server: MIT.");
  });

  it("never assumes a license", () => {
    const unknown = entry({
      packageLicenses: undefined,
      repoStats: { ...entry().repoStats, license: undefined },
    });
    expect(licenseSummary(unknown)).toBeUndefined();
    expect(licenseAnswer(unknown)).toBeUndefined();
    const none = entry({
      packageLicenses: undefined,
      repoStats: { ...entry().repoStats, license: "NONE" },
    });
    expect(licenseAnswer(none)).toBe(
      "Source repo acme/server: no license file.",
    );
    // A hook can link the project it works on.
    expect(
      licenseAnswer(entry({ category: "hooks", packageLicenses: undefined })),
    ).toBeUndefined();
  });
});
