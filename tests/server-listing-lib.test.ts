import { describe, expect, it } from "vitest";

import { validateMcpConfigText } from "@/lib/mcp-config-validator";
import { listingOf, serverLine } from "@/lib/server-listing-lib";
import type { Entry } from "@/types/registry";

const entry = (slug: string, identifiers: string[], extra = {}) =>
  ({ category: "mcp", slug, title: slug, identifiers, ...extra }) as Entry;

const servers = [
  entry("linear-old", ["mcp.linear.app/sse"]),
  entry("linear", ["mcp.linear.app/mcp"]),
  entry("playwright", ["@playwright/mcp"]),
  entry("github", ["github.com/github/github-mcp-server"]),
  entry("tavily", ["tavily-mcp"]),
];

const found = (config: object) =>
  validateMcpConfigText(
    JSON.stringify({ mcpServers: { it: config } }),
  ).servers.map((server) => listingOf(server, servers)?.slug)[0];

describe("the directory's entry of a server in a config", () => {
  it("is found by package, image or address", () => {
    expect(
      found({ command: "npx", args: ["-y", "@playwright/mcp@1.2.3"] }),
    ).toBe("playwright");
    expect(
      found({ command: "/opt/homebrew/bin/npx", args: ["-y", "tavily-mcp"] }),
    ).toBe("tavily");
    expect(
      found({
        command: "docker",
        args: ["run", "-e", "TOKEN", "ghcr.io/github/github-mcp-server"],
      }),
    ).toBe("github");
  });

  it("is that of the same address before another one of the server", () => {
    expect(found({ url: "https://mcp.linear.app/mcp" })).toBe("linear");
    expect(found({ url: "https://mcp.linear.app/sse?key=1" })).toBe(
      "linear-old",
    );
  });

  it("is not a similar one", () => {
    expect(found({ command: "npx", args: ["playwright-mcp"] })).toBeUndefined();
    expect(found({ command: "node", args: ["server.js"] })).toBeUndefined();
    expect(found({ url: "https://example.com/mcp" })).toBeUndefined();
  });

  it("shows the command without the key that it held", () => {
    const { servers: checked } = validateMcpConfigText(
      JSON.stringify({
        mcpServers: {
          it: { command: "npx", args: ["x", "--api-key=sk-live-123456789012"] },
        },
      }),
    );
    expect(serverLine(checked[0])).not.toContain("sk-live");
    expect(serverLine(checked[0])).toContain("npx x --api-key=");
  });
});
