import { describe, expect, it } from "vitest";

import { entryPackages } from "../scripts/lib/entry-packages.mjs";

const config = (command: string, ...args: string[]) =>
  JSON.stringify({ mcpServers: { demo: { command, args } } });
const packages = (over: Record<string, unknown>) =>
  entryPackages({ category: "mcp", ...over });

describe("entryPackages", () => {
  it.each([
    [config("npx", "-y", "@scope/server@1.2.3", "--flag"), "npm:@scope/server"],
    [config("npx", "--package=server-pkg", "server"), "npm:server-pkg"],
    [config("cmd", "/c", "npx", "-y", "server@latest"), "npm:server"],
    [config("pnpm", "dlx", "server"), "npm:server"],
    [config("uvx", "--python", "3.12", "My-Server[cli]>=1"), "pypi:my-server"],
    [config("uvx", "--from", "server-pkg==2.0", "run"), "pypi:server-pkg"],
    [config("uv", "tool", "run", "server"), "pypi:server"],
    [config("pipx", "run", "--spec", "server-pkg", "x"), "pypi:server-pkg"],
  ])("reads the package a config runs: %s", (configSnippet, expected) => {
    expect(packages({ configSnippet })).toEqual([expected]);
  });

  it("reads the install command only when the config names no package", () => {
    const installCommand = "claude mcp add demo -- npx -y from-install";
    expect(packages({ installCommand })).toEqual(["npm:from-install"]);
    expect(
      packages({ installCommand, configSnippet: config("npx", "from-config") }),
    ).toEqual(["npm:from-config"]);
    expect(
      packages({ installCommand: "pip install server && server --setup" }),
    ).toEqual(["pypi:server"]);
  });

  it("names no package for a path, a repository, a bridge or another category", () => {
    for (const configSnippet of [
      config("node", "dist/index.js"),
      config("npx", "github:owner/repo"),
      config("uvx", "--from", "git+https://github.com/owner/repo", "server"),
      config("npx", "mcp-remote", "https://example.com/mcp"),
      config("docker", "run", "owner/image"),
      '{ "url": "https://example.com/mcp" }',
      "Ask the vendor.",
    ]) {
      expect(packages({ configSnippet }), configSnippet).toEqual([]);
    }
    expect(
      packages({ installCommand: "pip install -r requirements.txt" }),
    ).toEqual([]);
    expect(
      packages({ category: "skills", installCommand: "npx skills add o/r" }),
    ).toEqual([]);
  });
});
