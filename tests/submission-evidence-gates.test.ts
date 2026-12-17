import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { analyzeDirectContentRisk } from "@heyclaude/registry/submission-risk";
import { repoRoot } from "./helpers/registry-fixtures";

const EVIDENCE_FLAGS = [
  "unpinned_package_install",
  "self_submission_without_disclosure",
];
const FILENAME = "content/mcp/example-server.mdx";

function entry({ config, disclosure = "", repoOwner = "someone-else" }) {
  return `---
title: Example Server
slug: example-server
category: mcp
description: Example MCP server used to compare the two submission gates.
author: Example
dateAdded: "2026-12-01"
repoUrl: https://github.com/${repoOwner}/example-server
documentationUrl: https://github.com/${repoOwner}/example-server#readme
${disclosure ? `disclosure: ${disclosure}\n` : ""}configSnippet: '${config}'
submittedBy: contributor
submittedByUrl: https://github.com/contributor
---

Example body.
`;
}

/** The two flags the registry gate (website preflight, maintainer CLI) raises. */
function registryFlags(content: string) {
  const report = analyzeDirectContentRisk({
    pullRequest: {
      number: 1,
      title: "content(mcp): add example server",
      user: { login: "Contributor" },
      head: {
        ref: "content/example-server",
        repo: { full_name: "contributor/awesome-claude" },
      },
      base: { repo: { full_name: "JSONbored/awesome-claude" } },
    },
    files: [{ filename: FILENAME, status: "added", content }],
  });
  return report.reviewFlags
    .filter((flag: { id: string }) => EVIDENCE_FLAGS.includes(flag.id))
    .map((flag: { id: string; detail: string }) => [flag.id, flag.detail]);
}

/** The same two flags from the script CI runs on a contributor's pull request. */
function ciFlags(content: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-evidence-"));
  const filesJson = path.join(dir, "files.json");
  const output = path.join(dir, "out.json");
  const summary = path.join(dir, "summary.md");
  fs.writeFileSync(
    filesJson,
    JSON.stringify([{ filename: FILENAME, status: "added", content }]),
  );
  try {
    execFileSync(
      process.execPath,
      [
        path.join(repoRoot, "scripts/ci/validate-content-policy.mjs"),
        "--repo-root",
        repoRoot,
        "--files-json",
        filesJson,
        "--output",
        output,
        "--source-type",
        "external_direct",
        "--pr-author",
        "Contributor",
      ],
      {
        cwd: repoRoot,
        stdio: "pipe",
        env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
      },
    );
  } catch {
    // Other policy checks may fail this fixture; the report is still written.
  }
  const report = JSON.parse(fs.readFileSync(output, "utf8"));
  return {
    flags: report.reviewFlags
      .filter((flag: { id: string }) => EVIDENCE_FLAGS.includes(flag.id))
      .map((flag: { id: string; detail: string }) => [flag.id, flag.detail]),
    summary: fs.readFileSync(summary, "utf8"),
  };
}

const UNPINNED =
  '{"mcpServers":{"example":{"command":"npx","args":["-y","example-server"]}}}';
const PINNED =
  '{"mcpServers":{"example":{"command":"npx","args":["-y","example-server@1.4.2"]}}}';

describe("submission evidence signals in both gates", () => {
  it("flags an unpinned install from the submitter's own repository", () => {
    const content = entry({ config: UNPINNED, repoOwner: "contributor" });
    const ci = ciFlags(content);
    expect(ci.flags).toEqual([
      ["unpinned_package_install", "example-server"],
      [
        "self_submission_without_disclosure",
        "Ask for the relationship in disclosure and for an observed result.",
      ],
    ]);
    expect(registryFlags(content)).toEqual(ci.flags);
    expect(ci.summary).toContain("### For the reviewer");
    expect(ci.summary).toContain(
      "- Install runs a package with no exact version, so readers get whatever is published that day: `example-server`",
    );
  });

  it("raises neither for a pinned install of someone else's project", () => {
    const content = entry({ config: PINNED });
    const ci = ciFlags(content);
    expect(ci.flags).toEqual([]);
    expect(registryFlags(content)).toEqual([]);
  });

  it("accepts a stated relationship for the submitter's own project", () => {
    const content = entry({
      config: PINNED,
      repoOwner: "contributor",
      disclosure: "maintainer",
    });
    expect(ciFlags(content).flags).toEqual([]);
    expect(registryFlags(content)).toEqual([]);
  });

  it("agrees on which packages are unpinned", () => {
    const config =
      '{"mcpServers":{"a":{"command":"uvx","args":["tool[cli]"]},"b":{"command":"npx","args":["@scope/pkg@latest"]},"c":{"command":"npx","args":["-y","fixed@2.0.0"]}}}';
    const content = entry({ config });
    const ci = ciFlags(content);
    expect(ci.flags).toEqual([
      ["unpinned_package_install", "tool, @scope/pkg"],
    ]);
    expect(registryFlags(content)).toEqual(ci.flags);
  });
});
