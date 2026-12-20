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
function outcome(message: unknown = { result: {} }) {
  return {
    status: 200,
    durationMs: 65,
    replies: new Map([[1, { message, durationMs: 41.6 }]]),
  };
}
const ok = outcome();
const caller = {
  userAgent: "claude-code/2.1",
  address: "203.0.113.9",
  protocolVersion: "2025-06-18",
  startedAt: new Date("2026-12-20T08:00:00.000Z"),
};

describe("mcpAnalyticsEvents", () => {
  it("uses the registered tool and argument names without their values", () => {
    const events = mcpAnalyticsEvents(
      one("tools/call", {
        name: "search",
        arguments: {
          query: "private words",
          "private key": true,
          context: "private goal",
          llm_model: "private model",
        },
      }),
      ok,
    );
    expect(events).toMatchObject([
      {
        event: "$mcp_tool_call",
        properties: {
          $mcp_tool_name: "search",
          $mcp_resource_name: "search",
          $mcp_duration_ms: 42,
          $mcp_is_error: false,
          $mcp_input_keys: ["query", "[redacted]"],
          $mcp_tool_category: "registry",
          $mcp_tool_description: expect.any(String),
          $mcp_intent: "registry.search",
          $mcp_intent_source: "inferred",
        },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("private");
    expect(events[0].properties).not.toHaveProperty("$mcp_llm_model");
  });

  it("prefers client metadata over self-reported model and accepts only known goal categories", () => {
    const call = (model: unknown) =>
      mcpAnalyticsEvents(
        one("tools/call", {
          name: "entry",
          arguments: { context: "evaluate", llm_model: "gpt-6" },
          _meta: { "x-codex-turn-metadata": { model } },
        }),
        ok,
      )[0].properties;
    expect(call("gpt-5.4")).toMatchObject({
      $mcp_intent: "evaluate",
      $mcp_intent_source: "context_parameter",
      $mcp_llm_model: "gpt-5.4",
      $mcp_llm_model_source: "client_metadata",
    });
    expect(call("secret")).toMatchObject({
      $mcp_llm_model: "gpt-6",
      $mcp_llm_model_source: "self_reported",
    });
  });

  it("records only known handshake and capability metadata", () => {
    const event = mcpAnalyticsEvents(
      one("initialize", {
        protocolVersion: "2025-11-25",
        clientInfo: { name: "Cursor private", version: "2.3.4" },
        capabilities: {
          elicitation: {},
          sampling: { tools: {}, private: {} },
          private: {},
          roots: { listChanged: true },
        },
      }),
      ok,
    )[0];
    expect(event).toMatchObject({
      event: "$mcp_initialize",
      properties: {
        $mcp_protocol_version: "2025-11-25",
        $mcp_client_name: "cursor",
        $mcp_client_version: "2.3.4",
        $mcp_client_capabilities: [
          "elicitation",
          "elicitation.form",
          "roots",
          "sampling",
          "sampling.tools",
        ],
      },
    });
    expect(JSON.stringify(event)).not.toContain("private");
    const list = mcpAnalyticsEvents(
      one("tools/list", {
        _meta: {
          "io.modelcontextprotocol/clientInfo": {
            name: "private",
            version: "private",
          },
          "io.modelcontextprotocol/clientCapabilities": {
            elicitation: { url: {} },
          },
        },
      }),
      outcome({ result: { tools: [{ name: "about" }, { name: "private" }] } }),
    )[0];
    expect(list.properties).toMatchObject({
      $mcp_listed_tool_names: ["about"],
      $mcp_tools_count: 1,
      $mcp_client_capabilities: ["elicitation", "elicitation.url"],
    });
    expect(JSON.stringify(list)).not.toContain("private");
  });

  it("maps resource URIs to templates and prompt names to known definitions", () => {
    for (const [uri, expected] of [
      [
        "heyclaude://entry/private/private?private",
        "heyclaude://entry/{category}/{slug}",
      ],
      ["heyclaude://category/private", "heyclaude://category/{category}"],
      ["heyclaude://feeds/directory", "heyclaude://feeds/directory"],
      ["https://private@example.com", "unknown"],
    ]) {
      const events = mcpAnalyticsEvents(
        one("resources/read", { uri }),
        outcome({
          result: {
            contents: [
              {
                text: '{"ok":false,"error":{"code":"not_found","message":"private"}}',
              },
            ],
          },
        }),
      );
      expect(events).toMatchObject([
        {
          event: "$mcp_resource_read",
          properties: {
            $mcp_resource_name: expected,
            $mcp_error_type: "missing_context",
          },
        },
      ]);
      expect(JSON.stringify(events)).not.toContain("private");
    }
    for (const method of ["resources/list", "resources/templates/list"])
      expect(mcpAnalyticsEvents(one(method), ok)[0].event).toBe(
        "$mcp_resources_list",
      );
    expect(mcpAnalyticsEvents(one("prompts/list"), ok)[0].event).toBe(
      "$mcp_prompts_list",
    );
    for (const name of ["asset.find", "private"]) {
      const events = mcpAnalyticsEvents(
        one("prompts/get", { name, arguments: { draft: "private" } }),
        ok,
      );
      expect(events[0]).toMatchObject({
        event: "$mcp_prompt_get",
        properties: {
          $mcp_resource_name: name === "private" ? "unknown" : name,
        },
      });
      expect(JSON.stringify(events)).not.toContain("private");
    }
  });

  it("reports bounded error labels and only sends server failures to Error Tracking", () => {
    const call = one("tools/call", { name: "entry" });
    for (const [status, type] of [
      [429, "rate_limited"],
      [403, "permission"],
      [400, "validation"],
      [500, "api_5xx"],
    ] as const) {
      const events = mcpAnalyticsEvents(call, { status, durationMs: 3 });
      expect(events[0].properties).toMatchObject({
        $mcp_is_error: true,
        $mcp_error_type: type,
        $mcp_error_status: status,
      });
      expect(events).toHaveLength(status === 500 ? 2 : 1);
    }
    for (const message of [
      { error: { code: -32603, message: "private" } },
      {
        result: {
          isError: true,
          structuredContent: {
            error: { code: "unavailable", details: "private" },
          },
        },
      },
    ]) {
      const events = mcpAnalyticsEvents(call, outcome(message));
      expect(events[1]).toMatchObject({
        event: "$exception",
        properties: {
          $exception_level: "error",
          $exception_source: "mcp.tool_call",
          $exception_list: [{ value: expect.any(String) }],
        },
      });
      expect(JSON.stringify(events)).not.toContain("private");
    }
    expect(
      mcpAnalyticsEvents(call, outcome({ error: { code: -32602 } }))[0]
        .properties.$mcp_error_type,
    ).toBe("validation");
    expect(
      mcpAnalyticsEvents(
        call,
        outcome({ result: { structuredContent: { isError: true } } }),
      )[0].properties.$mcp_is_error,
    ).toBe(false);
  });

  it("keeps the call without reporting zero latency when the Worker clock stands still", () => {
    const reply = outcome();
    reply.replies.get(1)!.durationMs = 0;
    const [event] = mcpAnalyticsEvents(
      one("tools/call", { name: "about" }),
      reply,
    );
    expect(event.event).toBe("$mcp_tool_call");
    expect(event.properties).not.toHaveProperty("$mcp_duration_ms");
  });

  it("matches out-of-order replies by typed ID and bounds the event count", () => {
    const call = rpc("tools/call", { name: "entry" });
    const events = mcpAnalyticsEvents(
      JSON.stringify([call, { ...call, id: "1" }, { ...call, id: 3 }]),
      {
        ...ok,
        replies: new Map<
          string | number,
          { message: unknown; durationMs: number }
        >([
          [
            "1",
            {
              message: {
                result: {
                  isError: true,
                  structuredContent: { error: { code: "invalid_request" } },
                },
              },
              durationMs: 12,
            },
          ],
          [1, { message: { result: {} }, durationMs: 13 }],
        ]),
      },
    );
    expect(events).toMatchObject([
      { properties: { $mcp_is_error: false, $mcp_duration_ms: 13 } },
      {
        properties: {
          $mcp_is_error: true,
          $mcp_duration_ms: 12,
          $mcp_error_type: "validation",
        },
      },
    ]);
    const batch = JSON.stringify(
      Array.from({ length: 15 }, (_, id) => ({ ...call, id })),
    );
    expect(
      mcpAnalyticsEvents(batch, { status: 503, durationMs: 1 }),
    ).toHaveLength(MCP_ANALYTICS_EVENT_LIMIT);
  });

  it("ignores notifications, unknown tools, unrecognized methods and non-final calls", () => {
    for (const body of [
      "not json",
      "[null,3]",
      one("constructor"),
      one("ping"),
      one("tools/call"),
      one("tools/call", { name: "private" }),
      '{"method":"tools/list"}',
    ]) {
      expect(mcpAnalyticsEvents(body, ok)).toEqual([]);
    }
    const call = one("tools/call", { name: "search" });
    expect(
      mcpAnalyticsEvents(call, outcome({ result: { resultType: "task" } })),
    ).toEqual([]);
    const round = mcpAnalyticsEvents(
      call,
      outcome({
        result: {
          resultType: "input_required",
          inputRequests: {
            private: { method: "elicitation/create", message: "private" },
            other: { method: "private" },
          },
        },
      }),
    );
    expect(round).toMatchObject([
      {
        event: "$mcp_input_required",
        properties: { $mcp_input_request_methods: ["elicitation/create"] },
      },
    ]);
    expect(JSON.stringify(round)).not.toContain("private");
  });

  it("uses the SDK payload shape without copying input values, results or text blocks", () => {
    const [event] = mcpAnalyticsEvents(
      one("tools/call", {
        name: "search",
        arguments: { query: "private", llm_model: "gpt-6" },
      }),
      outcome({
        result: {
          structuredContent: { ok: true, entries: [{ slug: "private" }] },
          content: [{ type: "text", text: "private" }],
        },
      }),
    );
    expect(event.properties).toMatchObject({
      $mcp_parameters: {
        request: {
          method: "tools/call",
          params: { name: "search", arguments: { query: "[redacted]" } },
        },
      },
      $mcp_response: {
        isError: false,
        structuredContent: { ok: true },
        content: [{ type: "text", text: "[redacted]" }],
      },
      $mcp_input_keys: ["query"],
      mcp_result_count: 1,
    });
    expect(JSON.stringify(event)).not.toContain("private");
  });

  it("groups only recognized client conversations by a daily hash", async () => {
    const uuid = "12345678-0000-4000-8000-000000000001";
    const session = async (
      userAgent: string,
      field: string,
      value: string,
      date = caller.startedAt,
    ) => {
      const events = mcpAnalyticsEvents(
        one("tools/call", { name: "about", _meta: { [field]: value } }),
        { ...ok, userAgent },
      );
      const { batch } = await mcpAnalyticsBatch(
        { key: "key", token: "t" },
        { ...caller, userAgent, startedAt: date },
        events,
      );
      expect(JSON.stringify(batch)).not.toContain(value);
      return batch[0].properties;
    };
    for (const [agent, key, id] of [
      ["Claude-Code/1", "com.anthropic/session", "private-123"],
      ["openai-mcp/1", "openai/session", "private-456"],
      ["Cursor/1", "gen_ai.conversation.id", "private-789"],
      ["Visual Studio Code/1", "vscode.conversationId", uuid],
      ["codex-mcp-client/1", "sessionId", uuid],
    ]) {
      const first = await session(agent, key, id);
      expect(first.$mcp_session_source).toBe("client_metadata");
      expect(first.$session_id).not.toBe(first.distinct_id);
      expect((await session(agent, key, id)).$session_id).toBe(
        first.$session_id,
      );
      expect(
        (await session(agent, key, id, new Date("2026-12-21"))).$session_id,
      ).not.toBe(first.$session_id);
    }
    expect((await session("curl", "sessionId", uuid)).$mcp_session_source).toBe(
      "generated",
    );
    expect(
      (await session("codex-mcp-client/1", "sessionId", "private"))
        .$mcp_session_source,
    ).toBe("generated");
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
      mcpAnalyticsEvents(one("tools/call", { name: "entry" }), ok),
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

  it("preserves PostHog harness distinctions without raw user-agent or vendor strings", async () => {
    for (const [userAgent, client] of [
      ["openai-mcp/1 (ChatGPT, private)", "openai-mcp chatgpt"],
      ["Claude-User", "claude-ai"],
      ["Visual Studio Code/1", "Visual Studio Code"],
      ["opencode/1", "opencode"],
      ["claude-code/2.1 (sdk-ts, private)", "claude-code"],
    ]) {
      const { batch } = await mcpAnalyticsBatch(
        { token: "t" },
        { ...caller, userAgent, vendorClient: "private" },
        [mcpRejectedEvent("rate_limited", 429)],
      );
      expect(batch[0].properties.$mcp_client_name).toBe(client);
      if (client === "claude-code")
        expect(batch[0].properties.$mcp_client_user_agent).toBe(
          "claude-code/ (sdk)",
        );
      expect(JSON.stringify(batch)).not.toContain("private");
    }
    const { batch } = await mcpAnalyticsBatch(
      { token: "t" },
      { ...caller, vendorClient: "ClaudeAI" },
      [mcpRejectedEvent("rate_limited", 429)],
    );
    expect(batch[0].properties.$mcp_vendor_client).toBe("claudeai");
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
    expect(body.batch[0].properties.$mcp_server_version).toEqual(
      expect.any(String),
    );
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
