import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  token: "",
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
  getEnvString: () => mocks.token,
  runWithCloudflareRuntime: mocks.runWithCloudflareRuntime,
}));

import {
  dispatchStatusProbe,
  STATUS_PROBE_CRON,
  STATUS_PROBE_DISPATCH_URL,
} from "@/lib/status-dispatch.server";
import setupStatusProbeScheduled from "../apps/web/plugins/status-probe-scheduled";

const repoRoot = join(__dirname, "..");

describe("dispatchStatusProbe", () => {
  it("does nothing without a token", async () => {
    const fetcher = vi.fn();
    expect(await dispatchStatusProbe("", fetcher)).toBe("no-token");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("asks GitHub to run the probe workflow on main", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await dispatchStatusProbe("token-1", fetcher)).toBe("dispatched");
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(STATUS_PROBE_DISPATCH_URL);
    expect(url).toContain("/actions/workflows/status-probe.yml/dispatches");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ ref: "main" });
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer token-1");
    expect(headers["user-agent"]).toBeTruthy();
    // Workers reject a fetch that sets a redirect mode.
    expect(init).not.toHaveProperty("redirect");
  });

  it("reports a refused or failed request without throwing", async () => {
    expect(
      await dispatchStatusProbe(
        "t",
        async () => new Response("no", { status: 403 }),
      ),
    ).toBe("failed HTTP 403");
    expect(
      await dispatchStatusProbe("t", async () => {
        throw new Error("offline");
      }),
    ).toBe("failed no response");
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
    mocks.token = "";
    mocks.runWithCloudflareRuntime.mockClear();
    vi.unstubAllGlobals();
  });

  it("runs on its own cron only", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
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
    // No token: nothing is sent, and the reason is logged.
    expect(error).toHaveBeenCalledWith("[status-probe] not started: no-token");
    error.mockRestore();
  });

  it("dispatches with the Worker's token", async () => {
    mocks.token = "token-2";
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await handler()({
      controller: { cron: STATUS_PROBE_CRON },
      env: {},
      context: {},
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(error).not.toHaveBeenCalled();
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
    const workflow = readFileSync(
      join(repoRoot, ".github/workflows/status-probe.yml"),
      "utf8",
    );
    expect(wrangler).toContain(`"${STATUS_PROBE_CRON}"`);
    expect(vite).toContain("./plugins/status-probe-scheduled.ts");
    expect(workflow).toContain("workflow_dispatch:");
  });
});
