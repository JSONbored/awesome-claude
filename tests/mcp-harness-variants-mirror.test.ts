import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import * as registryCopy from "../packages/registry/src/mcp-harness-variants-lib.js";
import * as packageCopy from "../packages/mcp/src/mcp-harness-variants-lib.js";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

describe("MCP harness variants mirror", () => {
  it("keeps the registry and MCP package copies byte-identical", () => {
    expect(read("../packages/mcp/src/mcp-harness-variants-lib.js")).toBe(
      read("../packages/registry/src/mcp-harness-variants-lib.js"),
    );
  });

  it("stays free of imports so the MCP package is self-contained", () => {
    expect(read("../packages/mcp/src/mcp-harness-variants-lib.js")).not.toMatch(
      /^\s*import\s/m,
    );
  });

  it.each([
    ["registry", registryCopy],
    ["MCP package", packageCopy],
  ])("translates a server from the %s copy", (_name, lib) => {
    const configSnippet = JSON.stringify({
      mcpServers: {
        files: {
          command: "npx",
          args: ["-y", "files-mcp"],
          env: { ROOT: "${ROOT}" },
        },
        docs: { type: "http", url: "https://example.com/mcp" },
        legacy: { type: "sse", url: "https://example.com/sse" },
      },
    });
    expect(lib.parseMcpServers(configSnippet)).toHaveLength(3);
    const variants = lib.buildMcpHarnessVariants({ configSnippet });
    // Codex and Zed have no SSE transport, so they are left out for this entry.
    expect(Object.keys(variants ?? {})).toEqual([
      "claude-code",
      "cursor",
      "vscode",
      "windsurf",
      "gemini",
    ]);
    expect(variants?.cursor?.configSnippet).toContain("${env:ROOT}");
    expect(variants?.gemini?.configSnippet).toContain('"httpUrl"');
    const codex = lib.buildMcpHarnessVariants({
      configSnippet: JSON.stringify({
        mcpServers: {
          files: {
            command: "npx",
            args: ["a b"],
            env: { ROOT: "${ROOT}", MODE: "x" },
          },
          docs: {
            type: "http",
            url: "https://example.com/mcp",
            headers: {
              Authorization: "Bearer ${TOKEN}",
              "X-Org": "${ORG}",
              "X-Team": "core",
            },
          },
        },
      }),
    })?.codex;
    expect(codex?.configSnippet).toContain('bearer_token_env_var = "TOKEN"');
    expect(codex?.configSnippet).toContain("[mcp_servers.files.env]");
    expect(
      lib.buildMcpHarnessVariants({ configSnippet: "nope" }),
    ).toBeUndefined();
    expect(
      lib.buildMcpHarnessVariants({
        configSnippet: JSON.stringify({
          mcpServers: { a: { command: "x", env: { K: "${K:-d}" } } },
        }),
      }),
    ).toBeUndefined();
  });
});
