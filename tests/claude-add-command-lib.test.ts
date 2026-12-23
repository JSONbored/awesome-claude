import path from "node:path";

import { describe, expect, it } from "vitest";

import { claudeInstallCommand } from "../packages/registry/src/claude-add-command-lib.js";
import { buildContentEntryFromMdx } from "../packages/registry/src/content-builder-lib.js";

const config = (mcpServers: object) => JSON.stringify({ mcpServers });
const demo = config({
  demo: { command: "npx", args: ["-y", "@a/demo@1.2.3"] },
});
const added = "claude mcp add demo -- npx -y @a/demo@1.2.3";

describe("claudeInstallCommand", () => {
  it("adds the server in place of a command that only starts it", () => {
    for (const command of [
      "npx -y @a/demo@1.2.3",
      "npx @a/demo",
      "npx -y @a/demo@latest --read-only",
      "DEMO_KEY=abc npx -y @a/demo",
      "",
    ])
      expect(claudeInstallCommand(command, demo), command).toBe(added);
    for (const [server, command, expected] of [
      [
        { command: "uvx", args: ["--with", "mcp<2", "a-mcp"] },
        "uvx --with 'mcp<2' a-mcp",
        "claude mcp add demo -- uvx --with 'mcp<2' a-mcp",
      ],
      [
        { command: "docker", args: ["mcp", "gateway", "run"] },
        "docker mcp gateway run",
        "claude mcp add demo -- docker mcp gateway run",
      ],
      [
        { command: "docker", args: ["run", "-i", "a/b:1.2"] },
        "docker run -i --rm a/b:latest",
        "claude mcp add demo -- docker run -i a/b:1.2",
      ],
    ] as [object, string, string][])
      expect(claudeInstallCommand(command, config({ demo: server }))).toBe(
        expected,
      );
  });

  it("puts the server behind the install of what it starts", () => {
    const server = config({ demo: { command: "demo-mcp", args: ["serve"] } });
    for (const command of [
      "npm install -g demo",
      "pip install demo",
      "uv tool install demo==1.2",
      "brew install a/tap/demo",
    ])
      expect(claudeInstallCommand(command, server)).toBe(
        `${command}\nclaude mcp add demo -- demo-mcp serve`,
      );
    // Somebody has to start this one first.
    const web = config({ demo: { type: "http", url: "http://localhost/mcp" } });
    expect(claudeInstallCommand("brew install demo", web)).toBe(
      "brew install demo",
    );
  });

  it("leaves a command that does more", () => {
    for (const command of [
      "claude mcp add demo -- npx -y @a/demo",
      "npx @a/demo init",
      "npx @a/demo install-mcp --client claude-code",
      "npm install -g demo && demo setup",
      "git clone https://github.com/a/demo && cd demo && npm ci",
      "npx another-package",
    ])
      expect(claudeInstallCommand(command, demo)).toBe(command);
    // With a setting that the command has no option for, or no config.
    const more = config({
      demo: { command: "npx", args: ["a"], timeout: 1e4 },
    });
    expect(claudeInstallCommand("npx a", more)).toBe("npx a");
    expect(claudeInstallCommand("npx a", "Text")).toBe("npx a");
    expect(claudeInstallCommand(undefined, undefined)).toBe("");
  });

  it("asks nobody to type a key into a terminal", () => {
    const server = { command: "npx", args: ["a"] };
    for (const more of [
      { env: { A_PRIVATE_KEY: "<your-private-key>" } },
      { env: { A_SESSION_STRING: "YOUR_SESSION" } },
      { env: { DATABASE_URI: "postgres://user:password@localhost/a" } },
      { env: { HEADERS: '{"Authorization":"Bearer abc"}' } },
      { args: ["a", "--api-key", "YOUR_KEY"] },
      { args: ["a", "--token=YOUR_TOKEN"] },
    ])
      expect(
        claudeInstallCommand("npx a", config({ demo: { ...server, ...more } })),
        JSON.stringify(more),
      ).toBe("npx a");
    // These hold none.
    const env = {
      A_KEY: "${A_KEY}",
      DATABASE_URI: "postgres://${A_USER}:${A_PASSWORD}@localhost/a",
      MAX_TOKENS: "4096",
      B_TOKEN: "",
    };
    expect(
      claudeInstallCommand("npx a", config({ demo: { ...server, env } })),
    ).toBe(
      "claude mcp add demo --env 'A_KEY=${A_KEY}' --env 'DATABASE_URI=postgres://${A_USER}:${A_PASSWORD}@localhost/a' --env MAX_TOKENS=4096 -- npx a",
    );
  });

  it("carries variables, headers and names as Claude Code takes them", () => {
    const servers = {
      "a.b c": {
        command: "npx",
        args: ["a", "--dir", "/my files"],
        env: { A_KEY: "${A_KEY}", MODE: "x" },
      },
      web: {
        type: "http",
        url: "https://a.dev/mcp?b=c&d=e",
        headers: { Authorization: "Bearer ${TOKEN}" },
      },
      old: { type: "sse", url: "https://a.dev/sse" },
    };
    // Claude Code fills in a variable at every start, so no key is in its file.
    expect(claudeInstallCommand("", config(servers)).split("\n")).toEqual([
      "claude mcp add a-b-c --env 'A_KEY=${A_KEY}' --env MODE=x -- npx a --dir '/my files'",
      "claude mcp add --transport http web 'https://a.dev/mcp?b=c&d=e' --header 'Authorization: Bearer ${TOKEN}'",
      "claude mcp add --transport sse old https://a.dev/sse",
    ]);
  });

  it("is the command of an entry, with a variable in the place of a key", () => {
    const repoRoot = process.cwd();
    const entry = buildContentEntryFromMdx({
      filePath: path.join(repoRoot, "content/mcp/demo.mdx"),
      fileName: "demo.mdx",
      category: "mcp",
      repoRoot,
      contentRoot: path.join(repoRoot, "content"),
      source: `---
title: Demo
slug: demo
description: A demo.
installCommand: npx -y demo-mcp
configSnippet: |-
  { "mcpServers": { "demo": { "command": "npx", "args": ["-y", "demo-mcp"],
    "env": { "DEMO_API_KEY": "YOUR_DEMO_API_KEY" } } } }
---

Text
`,
    });
    expect(entry.installCommand).toBe(
      "claude mcp add demo --env 'DEMO_API_KEY=${DEMO_API_KEY}' -- npx -y demo-mcp",
    );
  });
});
