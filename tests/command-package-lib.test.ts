import { describe, expect, it } from "vitest";

import {
  imageOfCommand,
  packageOfCommand,
  skillSourceOfCommand,
} from "../packages/mcp/src/command-package-lib.js";

const read = (
  reader: (words: string[]) => string | undefined,
  cases: [string, string | undefined][],
) => {
  for (const [command, expected] of cases)
    expect(reader(command.split(" ")), command).toBe(expected);
};

describe("packageOfCommand", () => {
  it("reads what a command runs or installs", () => {
    read(packageOfCommand, [
      ["npx -y @a/b@latest --port 3", "npm:@a/b"],
      ["npx -p a b", "npm:a"],
      ["claude mcp add x -- npx a", "npm:a"],
      ["npm install -g a", "npm:a"],
      ["pnpm dlx a", "npm:a"],
      ["uvx --python 3.13 a[mcp]>=1 --flag", "pypi:a"],
      ["uvx --from a b", "pypi:a"],
      ["uv tool install a==1.0", "pypi:a"],
      ["uv pip install a", "pypi:a"],
      ["uv add a", "pypi:a"],
      ["uv run --with a --python 3.10 b", "pypi:a"],
      ["uv run --with=a b", "pypi:a"],
      ["pip install --upgrade a", "pypi:a"],
      ["pipx run a scan .", "pypi:a"],
    ]);
  });

  it("knows none in anything else", () => {
    read(packageOfCommand, [
      ["postgres database", undefined],
      ["npm audit", undefined],
      ["npm run build", undefined],
      ["uv run server.py", undefined],
      ["uv python install", undefined],
      ["uv tool", undefined],
      ["uvx --from git+https://github.com/a/b c", undefined],
      // This only passes on what another server answers.
      ["npx mcp-remote https://mcp.a.dev/mcp", undefined],
      ["uv add mcp", undefined],
    ]);
  });
});

it("reads the image that Docker gets", () => {
  read(imageOfCommand, [
    ["docker run -i --rm -e KEY ghcr.io/a/b:v1 stdio", "ghcr.io/a/b:v1"],
    ["docker run -v ./data:/app/data -e A=b/c a/b", "a/b"],
    ["docker run -v /srv/a:/b --mount type=bind,src=/x a/b", "a/b"],
    ["docker pull a/b", "a/b"],
    ["docker run postgres", undefined],
    ["docker compose up", undefined],
    ["npm run a/b", undefined],
  ]);
});

it("reads where a skill comes from", () => {
  read(skillSourceOfCommand, [
    ["npx -y skills@latest add a/b --skill c", "https://github.com/a/b"],
    ["npx skills add -g https://a.dev/b", "https://a.dev/b"],
    ["npx skills add a/b@react -g -y", "https://github.com/a/b"],
    ["npx skills list", undefined],
    ["git add a/b", undefined],
  ]);
});
