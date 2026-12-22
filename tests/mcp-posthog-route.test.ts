import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithCloudflareRuntime } from "../apps/web/src/lib/cloudflare-env.server";
import { POST } from "../apps/web/src/routes/api/mcp";
import { TOOL_DEFINITIONS } from "../packages/mcp/src/registry.js";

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

  it("lists the same tools as the package, and reports their names", async () => {
    const { response, posted } = await capture(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      {
        POSTHOG_PROJECT_TOKEN: "phc_test",
        CF_VERSION_METADATA: { id: "build-id" },
      },
    );
    const { result } = await response.json();
    // The app directories refuse fields and tools that only serve statistics.
    expect(result.tools).toEqual(TOOL_DEFINITIONS);
    expect(posted[0].body.batch[0]).toMatchObject({
      event: "$mcp_tools_list",
      properties: {
        $mcp_listed_tool_names: TOOL_DEFINITIONS.map(({ name }) => name),
        $mcp_server_version: expect.any(String),
        $mcp_server_build: "build-id",
      },
    });
  });

  it("ignores the fields that an older list of tools had", async () => {
    const { response, posted } = await capture(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "about",
          arguments: {
            context: "learn",
            llm_model: "gpt-6",
            conversation_id: "00000000-0000-7000-8000-000000000001",
          },
        },
      }),
      { POSTHOG_PROJECT_TOKEN: "phc_test", MCP_ANALYTICS_KEY: "key" },
    );
    const { result } = await response.json();
    expect(result.isError).toBe(false);
    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify(result.structuredContent) },
    ]);
    const sent = JSON.stringify(posted);
    expect(sent).toContain('"$mcp_session_source":"generated"');
    for (const value of ["learn", "gpt-6", "00000000-0000-7000"])
      expect(sent).not.toContain(value);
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
