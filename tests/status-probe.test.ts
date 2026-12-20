import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: null as unknown,
  runWithCloudflareRuntime: vi.fn(
    (
      _request: Request,
      _env: unknown,
      _ctx: unknown,
      callback: () => unknown,
    ) => callback(),
  ),
}));

vi.mock("@/lib/cloudflare-env.server", () => ({
  getEnvString: () => "",
  getCloudflareBinding: () => mocks.db ?? undefined,
  runWithCloudflareRuntime: mocks.runWithCloudflareRuntime,
}));

import { STATUS_SERVICES } from "@/lib/status-lib";
import {
  checkService,
  checkServiceWithRetry,
  recordStatusChecks,
  runStatusProbe,
  STATUS_PROBE_CRON,
  STATUS_PROBE_TARGETS,
} from "@/lib/status-probe.server";
import setupStatusProbeScheduled from "../apps/web/plugins/status-probe-scheduled";

const repoRoot = join(__dirname, "..");

const HEALTHY: Record<string, () => Response> = {
  "https://heyclau.de/": () =>
    new Response("<html>", {
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
  "https://heyclau.de/api/registry/manifest": () =>
    new Response("{}", { headers: { "content-type": "application/json" } }),
  "https://heyclau.de/api/mcp": () =>
    new Response(
      '{"result":{"isError":false,"structuredContent":{"ok":true}},"jsonrpc":"2.0","id":1}',
      {
        headers: { "content-type": "application/json" },
      },
    ),
  "https://heyclau.de/feed.xml": () =>
    new Response("<rss>", {
      headers: { "content-type": "application/rss+xml" },
    }),
  "https://registry.npmjs.org/@heyclaude/mcp/latest": () =>
    new Response("{}", { headers: { "content-type": "application/json" } }),
};
const healthy = (async (url: string) =>
  HEALTHY[url]()) as unknown as typeof fetch;

function fakeDb() {
  const runs: Array<{ sql: string; values: unknown[] }> = [];
  return {
    runs,
    prepare: (sql: string) => ({
      bind: (...values: unknown[]) => ({
        first: async () => null,
        all: async () => ({ results: [] }),
        run: async () => {
          runs.push({ sql, values });
          return { success: true };
        },
      }),
    }),
  };
}

describe("status probe checks", () => {
  it("has a target for each service the status page shows, and no other", () => {
    expect(Object.keys(STATUS_PROBE_TARGETS)).toEqual(
      STATUS_SERVICES.map((s) => s.id),
    );
  });

  it("reports each healthy service as up", async () => {
    for (const service of STATUS_SERVICES) {
      const result = await checkService(service.id, { fetcher: healthy });
      expect(result).toMatchObject({ id: service.id, ok: true, detail: "" });
    }
  });

  it("times an opted-out MCP tool call with a user agent and no redirect mode", async () => {
    const fetcher = vi.fn(async () => HEALTHY["https://heyclau.de/api/mcp"]());
    await checkService("mcp", { fetcher: fetcher as unknown as typeof fetch });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://heyclau.de/api/mcp");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({
      method: "tools/call",
      params: { name: "about" },
    });
    expect(init.headers).toMatchObject({ dnt: "1" });
    expect((init.headers as Record<string, string>)["user-agent"]).toContain(
      "status-probe",
    );
    // Workers reject a fetch that sets a redirect mode.
    expect(init).not.toHaveProperty("redirect");
  });

  it("measures latency with the given clock", async () => {
    let clock = 1000;
    const result = await checkService("site", {
      fetcher: healthy,
      now: () => (clock += 120),
    });
    expect(result.latencyMs).toBe(120);
  });

  it("names why a service is down", async () => {
    const down = async (response: () => Response | Promise<Response>) =>
      (
        await checkService("mcp", {
          fetcher: response as unknown as typeof fetch,
        })
      ).detail;
    expect(await down(() => new Response("x", { status: 503 }))).toBe(
      "HTTP 503",
    );
    expect(await down(() => new Response('{"result":{"isError":true}}'))).toBe(
      "unexpected answer",
    );
    expect(await down(() => new Response("not json"))).toBe(
      "unexpected answer",
    );
    expect(await down(() => new Response('{"error":{}}'))).toBe(
      "unexpected answer",
    );
    expect(
      (
        await checkService("api", {
          fetcher: (async () =>
            new Response("<html>", {
              headers: { "content-type": "text/html" },
            })) as unknown as typeof fetch,
        })
      ).detail,
    ).toBe("unexpected content type");
    expect(
      await down(() => {
        throw new DOMException("The operation timed out", "TimeoutError");
      }),
    ).toBe("timeout");
    expect(
      await down(() => {
        throw new TypeError("fetch failed");
      }),
    ).toBe("no response");
  });

  it("retries a failed check once before calling it down", async () => {
    const sleep = vi.fn(async () => undefined);
    let calls = 0;
    const flaky = (async () => {
      calls += 1;
      return calls === 1
        ? new Response("x", { status: 502 })
        : HEALTHY["https://heyclau.de/"]();
    }) as unknown as typeof fetch;
    expect(
      (await checkServiceWithRetry("site", { fetcher: flaky, sleep })).ok,
    ).toBe(true);
    expect(sleep).toHaveBeenCalledWith(5_000);

    const dead = (async () =>
      new Response("x", { status: 502 })) as unknown as typeof fetch;
    const result = await checkServiceWithRetry("site", {
      fetcher: dead,
      sleep,
      retryDelayMs: 1,
    });
    expect(result).toMatchObject({ ok: false, detail: "HTTP 502" });
  });
});

describe("status probe records", () => {
  it("counts each check, opens an incident for a failure and closes one on recovery", async () => {
    const db = fakeDb();
    await recordStatusChecks(
      db,
      [
        { id: "site", ok: true, latencyMs: 80, detail: "" },
        { id: "mcp", ok: false, latencyMs: 10_000, detail: "timeout" },
      ],
      "2026-12-20T07:10:00.000Z",
    );
    expect(db.runs).toHaveLength(4);
    expect(db.runs[0].sql).toContain("INSERT INTO status_checks_daily");
    expect(db.runs[0].values).toEqual([
      "2026-12-20",
      "site",
      0,
      80,
      "2026-12-20T07:10:00.000Z",
      1,
    ]);
    expect(db.runs[1].sql).toContain("UPDATE status_incidents SET resolved_at");
    expect(db.runs[1].values).toEqual(["2026-12-20T07:10:00.000Z", "site"]);
    expect(db.runs[2].values).toEqual([
      "2026-12-20",
      "mcp",
      1,
      10_000,
      "2026-12-20T07:10:00.000Z",
      0,
    ]);
    expect(db.runs[3].sql).toContain("WHERE NOT EXISTS");
    expect(db.runs[3].values).toEqual([
      "mcp",
      "2026-12-20T07:10:00.000Z",
      "timeout",
      "mcp",
    ]);
  });

  it("checks every service and records the run", async () => {
    const db = fakeDb();
    const results = await runStatusProbe({
      db,
      fetcher: healthy,
      nowIso: "2026-12-20T07:10:00Z",
    });
    expect(results?.map((r) => r.id)).toEqual(STATUS_SERVICES.map((s) => s.id));
    expect(db.runs).toHaveLength(STATUS_SERVICES.length * 2);
  });

  it("does nothing without the database binding", async () => {
    const fetcher = vi.fn();
    mocks.db = null;
    expect(
      await runStatusProbe({ fetcher: fetcher as unknown as typeof fetch }),
    ).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("status probe scheduled plugin", () => {
  type Handler = (payload: {
    controller?: { cron?: string };
    env: unknown;
    context: unknown;
  }) => Promise<void>;

  function handler() {
    let found: Handler | undefined;
    (setupStatusProbeScheduled as unknown as (app: unknown) => void)({
      hooks: {
        hook(name: string, callback: Handler) {
          if (name === "cloudflare:scheduled") found = callback;
        },
      },
    });
    return found!;
  }

  beforeEach(() => {
    mocks.db = null;
    mocks.runWithCloudflareRuntime.mockClear();
    vi.unstubAllGlobals();
  });

  it("runs on its own cron only, and records through the Worker's database", async () => {
    const db = fakeDb();
    mocks.db = db;
    vi.stubGlobal("fetch", healthy);
    await handler()({
      controller: { cron: "17 */6 * * *" },
      env: {},
      context: {},
    });
    expect(mocks.runWithCloudflareRuntime).not.toHaveBeenCalled();

    await handler()({
      controller: { cron: STATUS_PROBE_CRON },
      env: {},
      context: {},
    });
    expect(mocks.runWithCloudflareRuntime).toHaveBeenCalledOnce();
    expect(db.runs).toHaveLength(STATUS_SERVICES.length * 2);
  });

  it("logs a failed run instead of throwing", async () => {
    mocks.db = {
      prepare: () => {
        throw new Error("d1 offline");
      },
    };
    vi.stubGlobal("fetch", healthy);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await handler()({
      controller: { cron: STATUS_PROBE_CRON },
      env: {},
      context: {},
    });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it("is registered with the same cron in wrangler and the build", () => {
    const wrangler = readFileSync(
      join(repoRoot, "apps/web/wrangler.jsonc"),
      "utf8",
    );
    const vite = readFileSync(
      join(repoRoot, "apps/web/vite.config.ts"),
      "utf8",
    );
    expect(wrangler).toContain(`"${STATUS_PROBE_CRON}"`);
    // The Worker can only request its own domain with this flag.
    expect(wrangler).toContain("global_fetch_strictly_public");
    expect(vite).toContain("./plugins/status-probe-scheduled.ts");
  });
});
