import { describe, expect, it, vi } from "vitest";

import {
  MCP_ANALYTICS_EVENT_LIMIT,
  mcpAnalyticsBatch,
  mcpAnalyticsEvents,
  mcpAnalyticsVisitorId,
  mcpRejectedEvent,
  sendMcpAnalytics,
} from "../apps/web/src/lib/mcp-posthog-lib";

const rpc = (method: string, params?: unknown) => ({
  jsonrpc: "2.0",
  id: 1,
  method,
  params,
});
const one = (method: string, params?: unknown) =>
  JSON.stringify(rpc(method, params));
const TOOLS = new Set(["search", "entry"]);
const ok = {
  status: 200,
  durationMs: 41.6,
  responseText: '{"result":{"content":[]}}',
};
const caller = {
  userAgent: "claude-code/2.1",
  address: "203.0.113.9",
  protocolVersion: "2025-06-18",
  startedAt: new Date("2026-12-20T08:00:00.000Z"),
};

describe("mcpAnalyticsEvents", () => {
  it("names the tool, its latency and its outcome, and nothing the caller sent", () => {
    const events = mcpAnalyticsEvents(
      one("tools/call", {
        name: "search",
        arguments: { query: "private words" },
      }),
      ok,
      TOOLS,
    );
    expect(events).toEqual([
      {
        event: "$mcp_tool_call",
        properties: {
          $mcp_tool_name: "search",
          $mcp_duration_ms: 42,
          $mcp_is_error: false,
        },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("private words");
  });

  it("marks a tool error, a protocol error and a failed response", () => {
    const call = one("tools/call", { name: "entry" });
    const type = (outcome: Parameters<typeof mcpAnalyticsEvents>[1]) =>
      mcpAnalyticsEvents(call, outcome, TOOLS)[0].properties;
    expect(
      type({ ...ok, responseText: '{"result":{"content":[],"isError":true}}' }),
    ).toMatchObject({ $mcp_is_error: true, $mcp_error_type: "tool_error" });
    expect(
      type({
        ...ok,
        responseText: '{"jsonrpc":"2.0","id":1,"error":{"code":-32602}}',
      }),
    ).toMatchObject({ $mcp_is_error: true, $mcp_error_type: "protocol_error" });
    expect(type({ status: 500, durationMs: 3 })).toMatchObject({
      $mcp_is_error: true,
      $mcp_error_type: "http_500",
    });
    // An early "error" key inside a result is not a protocol error, and a large body is not parsed.
    expect(
      type({
        ...ok,
        responseText: '{"result":{"structuredContent":{"error":{"x":1}}}}',
      }).$mcp_is_error,
    ).toBe(false);
    expect(
      type({
        ...ok,
        responseText: `{"error":{"code":1},"pad":"${"x".repeat(5000)}"}`,
      }).$mcp_is_error,
    ).toBe(false);
    // A name shaped like a tool's that is not one of ours could carry a caller's own text.
    expect(
      mcpAnalyticsEvents(
        one("tools/call", { name: "jane.doe.gmail.com" }),
        ok,
        TOOLS,
      ),
    ).toEqual([]);
    // Text a tool returns is escaped inside the JSON, so it cannot look like the response's own error flag.
    const quoted = JSON.stringify({
      result: { content: [{ text: '"isError":true' }] },
    });
    expect(type({ ...ok, responseText: quoted }).$mcp_is_error).toBe(false);
  });

  it("counts the handshake and tool listings, and skips other methods and odd tool names", () => {
    expect(mcpAnalyticsEvents(one("initialize"), ok, TOOLS)).toEqual([
      { event: "$mcp_initialize", properties: {} },
    ]);
    expect(mcpAnalyticsEvents(one("tools/list"), ok, TOOLS)[0].event).toBe(
      "$mcp_tools_list",
    );
    expect(mcpAnalyticsEvents(one("ping"), ok, TOOLS)).toEqual([]);
    expect(
      mcpAnalyticsEvents(one("resources/read", { uri: "x" }), ok, TOOLS),
    ).toEqual([]);
    expect(
      mcpAnalyticsEvents(
        one("tools/call", { name: "Not A Tool <b>" }),
        ok,
        TOOLS,
      ),
    ).toEqual([]);
    expect(mcpAnalyticsEvents(one("tools/call"), ok, TOOLS)).toEqual([]);
    expect(mcpAnalyticsEvents("not json", ok, TOOLS)).toEqual([]);
    expect(mcpAnalyticsEvents("[null, 3]", ok, TOOLS)).toEqual([]);
  });

  it("cuts a batch and does not guess which call in it failed", () => {
    const batch = JSON.stringify(
      Array.from({ length: MCP_ANALYTICS_EVENT_LIMIT + 5 }, () =>
        rpc("tools/call", { name: "entry" }),
      ),
    );
    const events = mcpAnalyticsEvents(
      batch,
      {
        ...ok,
        responseText: '[{"result":{"isError":true}}]',
      },
      TOOLS,
    );
    expect(events).toHaveLength(MCP_ANALYTICS_EVENT_LIMIT);
    expect(
      events.every((event) => event.properties.$mcp_is_error === false),
    ).toBe(true);
  });
});

describe("mcpRejectedEvent", () => {
  it("carries the refusal code and status, and only a code of the expected shape", () => {
    expect(mcpRejectedEvent("rate_limited", 429)).toEqual({
      event: "mcp_request_rejected",
      properties: { reason: "rate_limited", status: 429 },
    });
    expect(mcpRejectedEvent("<script>", 400).properties.reason).toBe("other");
  });
});

describe("mcpAnalyticsVisitorId", () => {
  it("is stable within a day and changes with the day, the address, the client and the key", async () => {
    const id = await mcpAnalyticsVisitorId(
      "key",
      "2026-12-20",
      "203.0.113.9",
      "claude-code",
    );
    expect(id).toMatch(/^ses_[0-9a-f]{32}$/);
    expect(
      await mcpAnalyticsVisitorId(
        "key",
        "2026-12-20",
        "203.0.113.9",
        "claude-code",
      ),
    ).toBe(id);
    for (const other of [
      await mcpAnalyticsVisitorId(
        "key",
        "2026-12-21",
        "203.0.113.9",
        "claude-code",
      ),
      await mcpAnalyticsVisitorId(
        "key",
        "2026-12-20",
        "203.0.113.10",
        "claude-code",
      ),
      await mcpAnalyticsVisitorId("key", "2026-12-20", "203.0.113.9", "cursor"),
      await mcpAnalyticsVisitorId(
        "other",
        "2026-12-20",
        "203.0.113.9",
        "claude-code",
      ),
    ]) {
      expect(other).not.toBe(id);
    }
    expect(id).not.toContain("203");
  });

  it("is random per request without a key or an address", async () => {
    const first = await mcpAnalyticsVisitorId(
      "",
      "2026-12-20",
      "203.0.113.9",
      "curl",
    );
    const second = await mcpAnalyticsVisitorId(
      "",
      "2026-12-20",
      "203.0.113.9",
      "curl",
    );
    expect(first).toMatch(/^ses_[0-9a-f]{32}$/);
    expect(first).not.toBe(second);
    expect(
      await mcpAnalyticsVisitorId("key", "2026-12-20", "", "curl"),
    ).not.toBe(await mcpAnalyticsVisitorId("key", "2026-12-20", "", "curl"));
  });
});

describe("mcpAnalyticsBatch", () => {
  it("builds PostHog's batch body with no person profile, address or raw user agent", async () => {
    const body = await mcpAnalyticsBatch(
      { token: "phc_test", key: "key", serverVersion: "1.0.0" },
      caller,
      mcpAnalyticsEvents(one("tools/call", { name: "entry" }), ok, TOOLS),
    );
    expect(body.api_key).toBe("phc_test");
    expect(body.batch).toHaveLength(1);
    const [event] = body.batch;
    expect(event.event).toBe("$mcp_tool_call");
    expect(event.timestamp).toBe("2026-12-20T08:00:00.000Z");
    expect(event.properties).toMatchObject({
      $process_person_profile: false,
      $geoip_disable: true,
      $mcp_source: "posthog_mcp_analytics",
      $mcp_server_name: "heyclaude",
      $mcp_server_version: "1.0.0",
      $mcp_client_name: "claude-code",
      $mcp_protocol_version: "2025-06-18",
      $mcp_tool_name: "entry",
    });
    expect(event.properties.distinct_id).toBe(event.properties.$session_id);
    const text = JSON.stringify(body);
    expect(text).not.toContain("203.0.113.9");
    expect(text).not.toContain("claude-code/2.1");
  });

  it("drops a protocol version that is not a date", async () => {
    const body = await mcpAnalyticsBatch(
      { token: "t" },
      { ...caller, protocolVersion: "<x>" },
      [mcpRejectedEvent("rate_limited", 429)],
    );
    expect(body.batch[0].properties).not.toHaveProperty(
      "$mcp_protocol_version",
    );
    expect(body.batch[0].properties).not.toHaveProperty("$mcp_server_version");
  });
});

describe("sendMcpAnalytics", () => {
  const events = [mcpRejectedEvent("rate_limited", 429)];

  it("is off without a token and sends nothing for no events", async () => {
    const fetcher = vi.fn();
    expect(await sendMcpAnalytics({ token: "" }, caller, events, fetcher)).toBe(
      "off",
    );
    expect(await sendMcpAnalytics({ token: "t" }, caller, [], fetcher)).toBe(
      "empty",
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("posts to the batch endpoint of the configured host", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(
      await sendMcpAnalytics({ token: "t" }, caller, events, fetcher),
    ).toBe("sent");
    expect(
      await sendMcpAnalytics(
        { token: "t", host: "https://eu.i.posthog.com/" },
        caller,
        events,
        fetcher,
      ),
    ).toBe("sent");
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe("https://us.i.posthog.com/batch/");
    expect(calls[1][0]).toBe("https://eu.i.posthog.com/batch/");
    expect(calls[0][1].method).toBe("POST");
    // Workers reject a fetch that sets a redirect mode.
    expect(calls[0][1]).not.toHaveProperty("redirect");
  });

  it("reports a refusal or a network failure without throwing", async () => {
    expect(
      await sendMcpAnalytics(
        { token: "t" },
        caller,
        events,
        async () => new Response("", { status: 400 }),
      ),
    ).toBe("failed");
    expect(
      await sendMcpAnalytics({ token: "t" }, caller, events, async () => {
        throw new Error("offline");
      }),
    ).toBe("failed");
  });
});
