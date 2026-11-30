import { describe, expect, it } from "vitest";

import {
  loadMcpServerModules,
  warmMcpServer,
} from "@/lib/mcp-server-modules.server";

describe("MCP server warm-up", () => {
  it("loads the server modules once and reuses them", async () => {
    const first = loadMcpServerModules();
    expect(loadMcpServerModules()).toBe(first);
    const [
      { createHeyClaudeMcpServer },
      { WebStandardStreamableHTTPServerTransport },
    ] = await first;
    expect(typeof createHeyClaudeMcpServer).toBe("function");
    expect(typeof WebStandardStreamableHTTPServerTransport).toBe("function");
  });

  it("answers initialize and the list methods without reading a registry artifact", async () => {
    await expect(warmMcpServer()).resolves.toBe(4);
  });
});
