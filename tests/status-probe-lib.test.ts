import { describe, expect, it } from "vitest";

import { STATUS_SERVICES } from "@/lib/status-lib";
import {
  checkService,
  checkServiceWithRetry,
  STATUS_PROBE_SERVICES,
  statusProbeStatements,
} from "../scripts/lib/status-probe-lib.mjs";

const site = STATUS_PROBE_SERVICES[0];
const answer = (status: number, body: string) => async () =>
  new Response(body, { status });

describe("status probe", () => {
  it("checks the services the status page shows", () => {
    expect(STATUS_PROBE_SERVICES.map((s) => s.id)).toEqual(
      STATUS_SERVICES.map((s) => s.id),
    );
  });

  it("accepts the answer each service gives when it is healthy", () => {
    const healthy: Record<string, string> = {
      site: "<title>HeyClaude</title>",
      api: '{"schemaVersion":1}',
      mcp: '{"result":{},"jsonrpc":"2.0","id":1}',
      feeds: '<?xml version="1.0"?><rss version="2.0">',
      npm: '{"name":"@heyclaude/mcp","version":"1.0.0"}',
    };
    for (const service of STATUS_PROBE_SERVICES) {
      expect(service.expect(200, healthy[service.id])).toBeNull();
      expect(service.expect(503, healthy[service.id])).toBe("HTTP 503");
      expect(service.expect(200, "something else")).not.toBeNull();
    }
  });

  it("reports a healthy service as up with its latency", async () => {
    let clock = 1000;
    const result = await checkService(
      site,
      answer(200, "HeyClaude"),
      () => (clock += 120),
    );
    expect(result).toEqual({
      id: "site",
      ok: true,
      latencyMs: 120,
      detail: "",
    });
  });

  it("reports a wrong status, a failed request and a timeout as down", async () => {
    expect((await checkService(site, answer(502, ""))).detail).toBe("HTTP 502");
    const refused = await checkService(site, async () => {
      throw new TypeError("fetch failed");
    });
    expect(refused).toMatchObject({ ok: false, detail: "no response" });
    const slow = await checkService(site, async () => {
      throw new DOMException(
        "The operation was aborted due to timeout",
        "TimeoutError",
      );
    });
    expect(slow.detail).toBe("timeout");
  });

  it("checks a failed service once more before calling it down", async () => {
    const answers = [answer(500, ""), answer(200, "HeyClaude")];
    const waits: number[] = [];
    const result = await checkServiceWithRetry(site, {
      fetcher: () => answers.shift()!(),
      retryDelayMs: 5,
      sleep: async (ms: number) => void waits.push(ms),
    });
    expect(result.ok).toBe(true);
    expect(waits).toEqual([5]);

    let calls = 0;
    const up = await checkServiceWithRetry(site, {
      fetcher: () => ((calls += 1), answer(200, "HeyClaude")()),
      sleep: async () => {
        throw new Error("no retry expected");
      },
    });
    expect(up.ok).toBe(true);
    expect(calls).toBe(1);
  });

  it("writes the day's counts, opens an incident for a failure and closes those that recovered", () => {
    const statements = statusProbeStatements(
      [
        { id: "site", ok: true, latencyMs: 210.4, detail: "" },
        { id: "mcp", ok: false, latencyMs: 15000, detail: "it's down" },
      ],
      "2026-12-20T04:30:00.000Z",
    );
    expect(statements).toHaveLength(3);
    expect(statements[0]).toContain(
      "('2026-12-20', 'site', 1, 0, 210, '2026-12-20T04:30:00.000Z', 1)",
    );
    expect(statements[0]).toContain(
      "('2026-12-20', 'mcp', 1, 1, 15000, '2026-12-20T04:30:00.000Z', 0)",
    );
    expect(statements[0]).toContain("ON CONFLICT(day, service) DO UPDATE");
    expect(statements[1]).toContain(
      "SELECT 'mcp', '2026-12-20T04:30:00.000Z', 'it''s down'",
    );
    expect(statements[1]).toContain("WHERE NOT EXISTS");
    expect(statements[2]).toContain(
      "resolved_at IS NULL AND service IN ('site')",
    );
  });

  it("writes nothing for an empty run and no close statement when everything is down", () => {
    expect(statusProbeStatements([], "2026-12-20T04:30:00.000Z")).toEqual([]);
    const down = statusProbeStatements(
      [{ id: "site", ok: false, latencyMs: 1, detail: "HTTP 500" }],
      "2026-12-20T04:30:00.000Z",
    );
    expect(down).toHaveLength(2);
    expect(down.join(" ")).not.toContain("UPDATE status_incidents");
  });
});
