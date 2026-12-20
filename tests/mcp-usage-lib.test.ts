import { describe, expect, it } from "vitest";

import {
  MCP_USAGE_BATCH_LIMIT,
  mcpClientFamily,
  mcpUsageCalls,
  mcpUsageDay,
  recordMcpUsage,
} from "../apps/web/src/lib/mcp-usage-lib";

const rpc = (method: string, params?: unknown) =>
  JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });

function fakeDb(failAfter = Infinity) {
  const writes: unknown[][] = [];
  return {
    writes,
    db: {
      prepare: (query: string) => ({
        bind: (...values: unknown[]) => ({
          first: async () => null,
          all: async () => ({ results: [] }),
          run: async () => {
            if (writes.length >= failAfter) {
              throw new Error("no such table: mcp_usage_daily");
            }
            expect(query).toContain("ON CONFLICT(day, method, tool, client)");
            writes.push(values);
            return { success: true };
          },
        }),
      }),
    },
  };
}

describe("mcpUsageCalls", () => {
  it("counts a tool call by its name and nothing else from the arguments", () => {
    expect(
      mcpUsageCalls(
        rpc("tools/call", {
          name: "search",
          arguments: { query: "private words" },
        }),
      ),
    ).toEqual([{ method: "tools/call", tool: "search" }]);
  });

  it("counts list and read methods without a name", () => {
    expect(mcpUsageCalls(rpc("tools/list"))).toEqual([
      { method: "tools/list", tool: "" },
    ]);
    expect(
      mcpUsageCalls(rpc("resources/read", { uri: "heyclaude://x" })),
    ).toEqual([{ method: "resources/read", tool: "" }]);
  });

  it("skips pings, notifications and unknown methods", () => {
    expect(mcpUsageCalls(rpc("ping"))).toEqual([]);
    expect(mcpUsageCalls(rpc("notifications/initialized"))).toEqual([]);
    expect(mcpUsageCalls(rpc("anything/else"))).toEqual([]);
  });

  it("stores 'unknown' for a name that is not registered for this method", () => {
    for (const name of [
      "jane.doe.gmail.com",
      "asset.find",
      "DROP TABLE x",
      "a".repeat(60),
      "",
      7,
      undefined,
    ]) {
      expect(mcpUsageCalls(rpc("tools/call", { name }))).toEqual([
        { method: "tools/call", tool: "unknown" },
      ]);
    }
    expect(mcpUsageCalls(rpc("prompts/get", { name: "asset.find" }))).toEqual([
      { method: "prompts/get", tool: "asset.find" },
    ]);
    expect(mcpUsageCalls(rpc("prompts/get", { name: "search" }))).toEqual([
      { method: "prompts/get", tool: "unknown" },
    ]);
    expect(mcpUsageCalls(rpc("prompts/get"))).toEqual([
      { method: "prompts/get", tool: "unknown" },
    ]);
  });

  it("reads a batch up to the limit and ignores bad members", () => {
    const batch = [
      null,
      "x",
      { method: 5 },
      ...Array.from({ length: MCP_USAGE_BATCH_LIMIT + 5 }, () => ({
        method: "tools/list",
      })),
    ];
    expect(mcpUsageCalls(JSON.stringify(batch))).toHaveLength(
      MCP_USAGE_BATCH_LIMIT - 3,
    );
  });

  it("returns nothing for a body that is not JSON", () => {
    expect(mcpUsageCalls("not json")).toEqual([]);
    expect(mcpUsageCalls("null")).toEqual([]);
  });
});

describe("mcpClientFamily", () => {
  it("maps a User-Agent to a fixed family", () => {
    expect(mcpClientFamily("claude-code/2.1.0")).toBe("claude-code");
    expect(mcpClientFamily("Claude-User/1.0")).toBe("claude");
    expect(mcpClientFamily("heyclaude-mcp/0.19.0")).toBe("heyclaude-mcp");
    expect(mcpClientFamily("Cursor/1.2")).toBe("cursor");
    expect(mcpClientFamily("node")).toBe("node");
    expect(mcpClientFamily("python-httpx/0.27")).toBe("python");
    expect(mcpClientFamily("curl/8.7.1")).toBe("curl");
    expect(mcpClientFamily("SomethingNew/9")).toBe("other");
    expect(mcpClientFamily(null)).toBe("none");
  });
});

describe("recordMcpUsage", () => {
  it("writes one upsert per call with the day and client", async () => {
    const { db, writes } = fakeDb();
    const written = await recordMcpUsage(
      db,
      [
        { method: "tools/call", tool: "entry" },
        { method: "tools/list", tool: "" },
      ],
      "cursor",
      "2026-12-19",
    );
    expect(written).toBe(2);
    expect(writes).toEqual([
      ["2026-12-19", "tools/call", "entry", "cursor"],
      ["2026-12-19", "tools/list", "", "cursor"],
    ]);
  });

  it("does nothing without a database or calls", async () => {
    expect(
      await recordMcpUsage(null, [{ method: "tools/list", tool: "" }], "x"),
    ).toBe(0);
    expect(await recordMcpUsage(fakeDb().db, [], "x")).toBe(0);
  });

  it("stops quietly when the table is missing", async () => {
    const { db } = fakeDb(1);
    const written = await recordMcpUsage(
      db,
      [
        { method: "tools/list", tool: "" },
        { method: "tools/list", tool: "" },
      ],
      "x",
    );
    expect(written).toBe(1);
  });

  it("uses the UTC day", () => {
    expect(mcpUsageDay(new Date("2026-12-19T23:59:59Z"))).toBe("2026-12-19");
  });
});
