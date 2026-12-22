import { describe, expect, it } from "vitest";

import { hostedServiceOf } from "@heyclaude/registry/entry-source";

import {
  licenseAnswer,
  licenseSummary,
  type EntryLicenseSource,
} from "@/lib/entry-license-lib";

const local = '{ "command": "npx", "args": ["-y", "@acme/server"] }';
const hosted = '{ "type": "http", "url": "https://mcp.acme.dev/mcp" }';
const entry = (over: Partial<EntryLicenseSource> = {}): EntryLicenseSource => ({
  category: "mcp",
  slug: "server",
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

  it("says when a license does not cover the hosted service", () => {
    const service = entry({
      configSnippet: hosted,
      packageLicenses: undefined,
    });
    // The header has no room to say what the license leaves out.
    expect(licenseSummary(service)).toBeUndefined();
    expect(licenseAnswer(service)).toBe(
      "Source repo acme/server: MIT. This does not cover the hosted service at mcp.acme.dev.",
    );
    // A server that also runs locally from its package.
    const both = entry({ configSnippet: hosted });
    expect(licenseSummary(both)).toBe(
      "npm package license: ISC · source repo license: MIT",
    );
    expect(licenseAnswer(both)).toContain("hosted service at mcp.acme.dev.");
  });

  it("keeps apart a hosted service and a server the reader runs", () => {
    const at = (configSnippet: string, installCommand?: string) =>
      hostedServiceOf(entry({ configSnippet, installCommand }));
    const url = (address: string) => `{ "type": "http", "url": "${address}" }`;
    for (const address of [
      "http://localhost:6280/mcp",
      "http://127.0.0.1:8288/mcp",
      "http://host.docker.internal:3000/sse",
      "http://192.168.1.4/mcp",
      "https://<your-host>/mcp",
      "https://your-workspace.example.com/mcp",
      "${SERVER_URL}",
    ]) {
      expect(at(url(address)), address).toBeUndefined();
    }
    expect(at(url("https://mcp.linear.app/mcp"))).toBe("mcp.linear.app");
    expect(at(url("https://mcp.tinybird.co?token=YOUR_TOKEN"))).toBe(
      "mcp.tinybird.co",
    );
    expect(at(url("https://ACCOUNT.snowflakecomputing.com/api"))).toBe(
      "snowflakecomputing.com",
    );
    expect(at("", "claude mcp add --transport http x https://a.io/mcp")).toBe(
      "a.io",
    );
    expect(
      at('{ "command": "npx", "args": ["mcp-remote", "https://b.io/sse"] }'),
    ).toBe("b.io");
    expect(
      hostedServiceOf(
        entry({ configSnippet: "", copySnippet: url("https://c.io/mcp") }),
      ),
    ).toBe("c.io");
    // A gateway that registers someone else's server as an example.
    const gateway = {
      url: "https://github.com/mcpjungle/MCPJungle",
      license: "MPL-2.0",
    };
    expect(
      hostedServiceOf(
        entry({
          configSnippet: url("https://mcp.context7.com/mcp"),
          repoStats: gateway,
        }),
      ),
    ).toBeUndefined();
    // Another address in the config is not the server.
    expect(
      at('{ "command": "npx", "env": { "API": "https://api.acme.io" } }'),
    ).toBeUndefined();
  });

  it("treats -only and -or-later as different licenses", () => {
    const strict = entry({
      packageLicenses: [
        { registry: "pypi", name: "acme", license: "GPL-3.0-only" },
        { registry: "npm", name: "acme", license: "GPL-3.0-or-later" },
      ],
      repoStats: undefined,
    });
    expect(licenseSummary(strict)).toBe(
      "PyPI package license: GPL-3.0-only · npm package license: GPL-3.0-or-later",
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

  it("states the license of a folder that has its own", () => {
    // The build shortens the link of an entry to the repository.
    const url = "https://github.com/anthropics/claude-plugins-official";
    const security = entry({
      category: "plugins",
      slug: "claude-security",
      configSnippet: undefined,
      packageLicenses: undefined,
      repoStats: { url, license: "Apache-2.0" },
    });
    expect(licenseSummary(security)).toBe(
      "source repo license: proprietary, see its LICENSE file",
    );
    expect(licenseAnswer(security)).toBe(
      "Source repo anthropics/claude-plugins-official/plugins/claude-security: proprietary, see its LICENSE file.",
    );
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
