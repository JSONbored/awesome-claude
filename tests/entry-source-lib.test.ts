import { describe, expect, it } from "vitest";

import { dependsOnRepo } from "@heyclaude/registry/entry-source";

const repoUrl = "https://github.com/acme/thing";
const local = '{"mcpServers":{"t":{"command":"npx","args":["thing-mcp"]}}}';
const hosted = '{"mcpServers":{"t":{"url":"https://mcp.acme.dev/mcp"}}}';

describe("dependsOnRepo", () => {
  it("is true for a tool, and for software that runs from the repository", () => {
    for (const entry of [
      { category: "tools", repoUrl },
      { category: "mcp", repoUrl, configSnippet: local },
      {
        category: "skills",
        repoUrl,
        installCommand: "npx skills add acme/thing",
      },
      {
        category: "hooks",
        repoUrl,
        installCommand: "git clone https://github.com/Acme/Thing",
      },
    ])
      expect(dependsOnRepo(entry), entry.category).toBe(true);
  });

  it("is false for a hosted service, and for a project that is only mentioned", () => {
    for (const entry of [
      { category: "mcp", repoUrl, configSnippet: hosted },
      {
        category: "mcp",
        repoUrl,
        installCommand:
          "claude mcp add --transport http thing https://mcp.acme.dev/mcp",
      },
      { category: "skills", repoUrl },
      { category: "agents", repoUrl },
      { category: "hooks", repoUrl },
    ])
      expect(dependsOnRepo(entry), entry.category).toBe(false);
  });
});
