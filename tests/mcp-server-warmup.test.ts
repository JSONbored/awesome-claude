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

describe("registry artifacts primed at startup", () => {
  it("parses the bundled registry-wide artifacts into the shared cache once", async () => {
    const { primeBundledRegistryArtifacts } =
      await import("@/lib/registry-bundled-artifacts.server");
    const { loadJsonDataFile } = await import("@/lib/content.server");
    const first = primeBundledRegistryArtifacts();
    expect(first).toBeGreaterThan(0);
    // Already loaded: priming again keeps what is there.
    expect(primeBundledRegistryArtifacts()).toBe(0);
    const index = await loadJsonDataFile<{ entries: unknown[] }>(
      "search-index.json",
    );
    expect(index.entries.length).toBeGreaterThan(0);
    expect(await loadJsonDataFile("search-index.json")).toBe(index);
  });

  it("runs one search over primed artifacts as part of the warm-up", async () => {
    const { primeBundledRegistryArtifacts } =
      await import("@/lib/registry-bundled-artifacts.server");
    const { createMcpArtifactReaders } =
      await import("@/lib/mcp-artifact-readers-lib");
    primeBundledRegistryArtifacts();
    await expect(
      warmMcpServer(createMcpArtifactReaders("https://heyclau.de")),
    ).resolves.toBe(5);
  });

  it("takes only registry-wide artifacts and never replaces a loaded one", async () => {
    const { primeSharedJsonArtifacts } = await import("@/lib/content.server");
    expect(primeSharedJsonArtifacts({ "entries/mcp/a.json": {} })).toBe(0);
    expect(
      primeSharedJsonArtifacts({ "submission-spec.json": { primed: true } }),
    ).toBe(1);
    expect(
      primeSharedJsonArtifacts({ "submission-spec.json": { primed: false } }),
    ).toBe(0);
  });
});
