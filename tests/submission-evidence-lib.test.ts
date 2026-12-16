import { describe, expect, it } from "vitest";

import {
  installTextOf,
  isSelfSubmission,
  unpinnedPackageRuns,
} from "../packages/registry/src/submission-evidence-lib.js";
import { analyzeDirectContentRisk } from "../packages/registry/src/submission-risk.js";

describe("unpinnedPackageRuns", () => {
  it("names packages that run without an exact version", () => {
    expect(
      unpinnedPackageRuns(
        [
          "claude mcp add demo -- npx -y demo-mcp",
          "npx @acme/server@latest serve",
          "uvx acme-tools",
          "uvx acme-extra[cli]@>=2",
          "npx --yes -- range-pkg@^1.2.0",
          '{"command":"npx","args":["-y","in-config"]}',
          "npx -y demo-mcp --flag",
        ].join("\n"),
      ),
    ).toEqual([
      "demo-mcp",
      "@acme/server",
      "acme-tools",
      "acme-extra",
      "range-pkg",
      "in-config",
    ]);
  });

  it("accepts exact versions and skips what is not a registry package", () => {
    for (const text of [
      "",
      undefined,
      "npx -y demo-mcp@1.2.3",
      "npx @acme/server@0.4.0-beta.1",
      "uvx acme-tools==2.0.1",
      "uvx acme-tools@2.0.1",
      "uvx acme-extra[cli]==2.0.1",
      '{"command":"npx","args":["-y","in-config@3.1.0"]}',
      "npx -y github:acme/server",
      "npx -y https://acme.dev/server.tgz",
      "npx ./local-script",
      "npx --package",
      "npx -y !bad",
      "uvx ~weird",
      "pip install acme",
      "runs with pnpx demo",
    ])
      expect(unpinnedPackageRuns(text)).toEqual([]);
  });
});

describe("installTextOf", () => {
  it("joins the install fields and keeps a snippet only when it installs", () => {
    expect(
      installTextOf({
        installCommand: "npx -y a",
        config_snippet: '{"mcpServers":{}}',
        copySnippet: "claude mcp add b -- npx -y b",
      }),
    ).toBe('npx -y a\n{"mcpServers":{}}\nclaude mcp add b -- npx -y b');
    expect(
      installTextOf({
        install_command: "uvx c",
        copy_snippet: "You are an agent. Run npx and report.",
      }),
    ).toBe("uvx c");
    expect(installTextOf({ copySnippet: '  {"a":1}' })).toBe('  {"a":1}');
    expect(installTextOf()).toBe("");
  });
});

describe("isSelfSubmission", () => {
  it("matches the submitter against the owner of a GitHub URL", () => {
    expect(isSelfSubmission("Acme", ["https://github.com/acme/server"])).toBe(
      true,
    );
    expect(isSelfSubmission("acme", ["https://www.github.com/ACME"])).toBe(
      true,
    );
    expect(
      isSelfSubmission("acme", [
        undefined,
        "not a url",
        "https://github.com/other/server",
        "https://gitlab.com/acme/server",
        "https://github.com/",
      ]),
    ).toBe(false);
    expect(isSelfSubmission("", ["https://github.com/acme/x"])).toBe(false);
    expect(isSelfSubmission(undefined)).toBe(false);
  });
});

describe("evidence signals in a direct content review", () => {
  const entry = (overrides: Record<string, unknown> = {}) => {
    const data: Record<string, unknown> = {
      title: "Evidence MCP",
      slug: "evidence-mcp",
      category: "mcp",
      description: "Source-backed MCP server used to test evidence signals.",
      repoUrl: "https://github.com/example/evidence-mcp",
      docsUrl: "https://example.dev/evidence-mcp",
      installCommand: "npx -y evidence-mcp@1.0.0",
      usageSnippet: "claude mcp add evidence -- npx -y evidence-mcp@1.0.0",
      safetyNotes: ["Runs a local MCP process."],
      privacyNotes: ["Only handles user-selected project context."],
      submittedBy: "contributor",
      submittedByUrl: "https://github.com/contributor",
      ...overrides,
    };
    const lines = Object.entries(data).flatMap(([key, value]) =>
      Array.isArray(value)
        ? [`${key}:`, ...value.map((item) => `  - ${item}`)]
        : [`${key}: ${JSON.stringify(value)}`],
    );
    return `---\n${lines.join("\n")}\n---\n\nBody.\n`;
  };
  const flags = (content: string, login = "contributor") =>
    analyzeDirectContentRisk({
      pullRequest: {
        number: 1,
        title: "feat(mcp): add evidence mcp",
        user: { login },
        head: {
          ref: "content/evidence-mcp",
          repo: { full_name: `${login}/awesome-claude` },
        },
        base: { repo: { full_name: "JSONbored/awesome-claude" } },
      },
      files: [
        {
          filename: "content/mcp/evidence-mcp.mdx",
          status: "added",
          content,
        },
      ],
    }).reviewFlags;

  it("flags an unpinned install and names the package", () => {
    const flag = flags(entry({ installCommand: "npx -y evidence-mcp" })).find(
      (item) => item.id === "unpinned_package_install",
    );
    expect(flag).toMatchObject({ severity: "low", detail: "evidence-mcp" });
    expect(flags(entry()).map((item) => item.id)).not.toContain(
      "unpinned_package_install",
    );
  });

  it("flags a maker listing their own project with no disclosure", () => {
    const own = entry({ repoUrl: "https://github.com/contributor/evidence" });
    expect(flags(own).map((item) => item.id)).toContain(
      "self_submission_without_disclosure",
    );
    expect(
      flags(
        entry({
          repoUrl: "https://github.com/contributor/evidence",
          disclosure: "Submitted by the maker.",
        }),
      ).map((item) => item.id),
    ).not.toContain("self_submission_without_disclosure");
    expect(flags(entry()).map((item) => item.id)).not.toContain(
      "self_submission_without_disclosure",
    );
  });
});
