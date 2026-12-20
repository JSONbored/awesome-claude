import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithCloudflareRuntime } from "../apps/web/src/lib/cloudflare-env.server";
import { POST } from "../apps/web/src/routes/api/mcp";

function mcpRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://heyclau.de/api/mcp", {
    method: "POST",
    headers: {
      host: "heyclau.de",
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "user-agent": "claude-code/2.1",
      "cf-connecting-ip": "203.0.113.9",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

/** Run one request as the Worker would, and return what was sent to PostHog once its waitUntil work is done. */
async function capture(request: Request, env: Record<string, unknown>) {
  const pending: Promise<unknown>[] = [];
  const posted: Array<{ url: string; body: any }> = [];
  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes("posthog.com")) return realFetch(input, init);
      posted.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response("{}", { status: 200 });
    },
  );
  const ctx = {
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  };
  const response = await runWithCloudflareRuntime(request, env, ctx, () =>
    POST(request),
  );
  await Promise.all(pending);
  return { response, posted };
}

describe("PostHog MCP analytics on the hosted route", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends nothing without a project token", async () => {
    const { response, posted } = await capture(
      mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      {},
    );
    expect(response.status).toBe(200);
    expect(posted).toEqual([]);
  });

  it("sends a tool call with its latency and outcome, and none of its arguments", async () => {
    const { response, posted } = await capture(
      mcpRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "about", arguments: {} },
      }),
      { POSTHOG_PROJECT_TOKEN: "phc_test", MCP_ANALYTICS_KEY: "key" },
    );
    expect(response.status).toBe(200);
    // The caller still gets the whole answer.
    expect(JSON.parse(await response.text()).result).toBeTruthy();
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe("https://us.i.posthog.com/batch/");
    expect(posted[0].body.api_key).toBe("phc_test");
    const [event] = posted[0].body.batch;
    expect(event.event).toBe("$mcp_tool_call");
    expect(event.properties).toMatchObject({
      $mcp_tool_name: "about",
      $mcp_is_error: false,
      $mcp_client_name: "claude-code",
      $process_person_profile: false,
    });
    expect(event.properties.$mcp_duration_ms).toBeGreaterThanOrEqual(0);
    const text = JSON.stringify(posted);
    expect(text).not.toContain("203.0.113.9");
    expect(text).not.toContain("claude-code/2.1");
  });

  it("advertises optional hosted metadata and reports the names actually listed", async () => {
    const { response, posted } = await capture(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      {
        POSTHOG_PROJECT_TOKEN: "phc_test",
        CF_VERSION_METADATA: { id: "build-id" },
      },
    );
    const { result } = await response.json();
    expect(result.tools).toHaveLength(11);
    for (const tool of result.tools) {
      expect(tool.inputSchema.properties).toMatchObject({
        ...(tool.name === "send_feedback"
          ? { summary: { type: "string" } }
          : { context: { type: "string" } }),
        conversation_id: { type: "string" },
        llm_model: { type: "string" },
      });
    }
    const names = result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toContain("get_more_tools");
    expect(posted[0].body.batch[0]).toMatchObject({
      event: "$mcp_tools_list",
      properties: {
        $mcp_listed_tool_names: names,
        $mcp_server_version: expect.any(String),
        $mcp_server_build: "build-id",
      },
    });
  });

  it("keeps analytics fields out of dispatch and groups calls only with a current handle", async () => {
    let firstDigest: string | undefined;
    const call = async (conversation_id?: string) => {
      const { response, posted } = await capture(
        mcpRequest(
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "about",
              arguments: {
                context: "learn",
                llm_model: "gpt-6",
                conversation_id,
              },
            },
          },
          { "x-anthropic-client": "private" },
        ),
        { POSTHOG_PROJECT_TOKEN: "phc_test", MCP_ANALYTICS_KEY: "key" },
      );
      const { result } = await response.json();
      expect(result.isError).toBe(false);
      expect(JSON.parse(result.content[0].text)).toEqual(
        result.structuredContent,
      );
      const handle = JSON.parse(result.content[1].text).conversation_id;
      expect(handle).toMatch(/^[a-f0-9-]{14}7[a-f0-9-]{21}$/);
      const props = posted[0].body.batch[0].properties;
      expect(props).toMatchObject({
        $mcp_intent: "learn",
        $mcp_llm_model: "gpt-6",
        $mcp_session_source: "conversation",
        $mcp_conversation_id: expect.stringMatching(/^[a-f0-9]{32}$/),
        $session_id: "ses_" + props.$mcp_conversation_id,
      });
      if (conversation_id === handle)
        expect(props.$mcp_conversation_id).toBe(firstDigest);
      firstDigest ??= props.$mcp_conversation_id;
      expect(JSON.stringify(posted)).not.toContain(handle);
      expect(JSON.stringify(posted)).not.toContain("private");
      return handle;
    };
    const first = await call("private");
    expect(await call(first)).toBe(first);
    expect(await call("00000000-0000-7000-8000-000000000001")).not.toBe(
      "00000000-0000-7000-8000-000000000001",
    );
  });

  it("accepts only categorical missing capability reports", async () => {
    const report = async (context: string) => {
      const { response, posted } = await capture(
        mcpRequest({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "get_more_tools", arguments: { context } },
        }),
        { POSTHOG_PROJECT_TOKEN: "phc_test" },
      );
      expect(JSON.stringify(posted)).not.toContain("private");
      return {
        result: (await response.json()).result,
        events: posted[0].body.batch,
      };
    };
    expect(await report("live data")).toMatchObject({
      result: { isError: false },
      events: [
        {
          event: "$mcp_missing_capability",
          properties: { $mcp_intent: "live data" },
        },
      ],
    });
    expect(await report("private")).toMatchObject({
      result: { isError: true },
      events: [
        {
          event: "$mcp_tool_call",
          properties: { $mcp_error_type: "validation" },
        },
      ],
    });
  });

  it("records categorical feedback without private report fields", async () => {
    const feedback = async (summary: string, details = "retried") => {
      const { posted } = await capture(
        mcpRequest({
          jsonrpc: "2.0",
          id: 9,
          method: "tools/call",
          params: {
            name: "send_feedback",
            arguments: {
              feedback_type: "issue",
              summary,
              tool_name: "entry",
              sentiment: "mixed",
              task_completed: false,
              details,
              friction_points: "arguments",
              suggested_improvement: "more examples",
            },
          },
        }),
        { POSTHOG_PROJECT_TOKEN: "phc_test" },
      );
      expect(JSON.stringify(posted)).not.toContain("private");
      return posted[0].body.batch;
    };
    expect(await feedback("unclear instructions")).toMatchObject([
      {
        event: "$mcp_feedback",
        properties: {
          $mcp_feedback_type: "issue",
          $mcp_feedback_summary: "unclear instructions",
          $mcp_feedback_details: "retried",
          $mcp_feedback_friction_points: "arguments",
          $mcp_feedback_suggested_improvement: "more examples",
          $mcp_feedback_sentiment: "mixed",
          $mcp_feedback_tool: "entry",
          $mcp_feedback_task_completed: false,
        },
      },
    ]);
    expect(await feedback("unclear instructions", "private")).toMatchObject([
      {
        event: "$mcp_tool_call",
        properties: { $mcp_error_type: "validation" },
      },
    ]);
    expect(await feedback("private")).toMatchObject([
      {
        event: "$mcp_tool_call",
        properties: { $mcp_error_type: "validation" },
      },
    ]);
  });

  it("separates unknown tool failures and never sends the attempted name", async () => {
    const { posted } = await capture(
      mcpRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "jane.doe.gmail.com", arguments: {} },
      }),
      { POSTHOG_PROJECT_TOKEN: "phc_test" },
    );
    expect(posted[0].body.batch).toMatchObject([
      {
        event: "$mcp_unknown_tool",
        properties: { $mcp_tool_name: "[redacted]", $mcp_is_error: true },
      },
    ]);
    expect(JSON.stringify(posted)).not.toContain("jane.doe");
  });

  it("answers as usual when the Worker has no waitUntil", async () => {
    const request = mcpRequest({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    const response = await runWithCloudflareRuntime(
      request,
      { POSTHOG_PROJECT_TOKEN: "phc_test" },
      {},
      () => POST(request),
    );
    expect(response.status).toBe(200);
    expect(
      JSON.parse(await response.text()).result.tools.length,
    ).toBeGreaterThan(0);
  });

  it("respects opt-outs on usage counts, tools and rejections while still enforcing limits", async () => {
    for (const header of ["dnt", "sec-gpc"]) {
      const prepare = vi.fn();
      const limit = vi.fn(async () => ({ success: true }));
      const env = {
        POSTHOG_PROJECT_TOKEN: "phc_test",
        SITE_DB: { prepare },
        API_MCP_RATE_LIMIT: { limit },
      };
      const body = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "about", arguments: { context: "learn" } },
      };
      const { response, posted } = await capture(
        mcpRequest(body, { [header]: "1" }),
        env,
      );
      expect(posted).toEqual([]);
      expect(prepare).not.toHaveBeenCalled();
      expect(limit).toHaveBeenCalledOnce();
      const { result } = await response.json();
      expect(result.structuredContent.ok).toBe(true);
      expect(result.content).toHaveLength(1);
      expect(
        (
          await capture(
            mcpRequest(body, { [header]: "1", "content-type": "text/plain" }),
            env,
          )
        ).posted,
      ).toEqual([]);
    }
  });

  it("keeps raw request metadata out of warning logs", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await capture(
        mcpRequest(
          {},
          {
            "content-type": "text/plain",
            "user-agent": "private",
            "cf-ray": "private",
          },
        ),
        {},
      );
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain("private");
    } finally {
      log.mockRestore();
    }
  });

  it("reports a refused request", async () => {
    const { response, posted } = await capture(
      mcpRequest(
        { jsonrpc: "2.0", id: 1, method: "tools/list" },
        { "content-type": "text/plain" },
      ),
      {
        POSTHOG_PROJECT_TOKEN: "phc_test",
        POSTHOG_HOST: "https://eu.i.posthog.com",
      },
    );
    expect(response.status).toBe(415);
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe("https://eu.i.posthog.com/batch/");
    expect(posted[0].body.batch[0]).toMatchObject({
      event: "mcp_request_rejected",
      properties: { reason: "invalid_content_type", status: 415 },
    });
  });
});
