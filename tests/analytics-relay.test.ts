import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { replayAnalytics } from "@/lib/analytics-relay.server";
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { recordUmamiEvent } from "@/lib/newsletter-send.server";
import { POST } from "@/routes/u.api.send";
import { sqliteSiteDb } from "./helpers/sqlite-site-db";

const site = "b734c138-2949-4527-9160-7fe5d0e81121";
const check = "00000000-0000-4000-8000-000000000000";
const token = "b".repeat(64);
const origin = "https://relay.example";
const legacy = "https://old.example";
let db: DatabaseSync;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(
    readFileSync(
      join(__dirname, "../apps/web/migrations/0021_analytics_buffer.sql"),
      "utf8",
    ),
  );
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

function runtime<T>(
  mode: string,
  callback: (req: Request) => T,
  website = site,
  config = JSON.stringify({ origin, token }),
  writer?: unknown,
) {
  const request = new Request("https://heyclau.de/u/api/send", {
    method: "POST",
    headers: {
      origin: "https://heyclau.de",
      "content-type": "application/json",
      "user-agent": "a test browser",
      "cf-connecting-ip": "192.0.2.111",
      "x-umami-cache": "signed.session",
    },
    body: JSON.stringify({
      type: "event",
      payload: { website, url: "/example?token=redact-me" },
    }),
  });
  return runWithCloudflareRuntime(
    request,
    {
      UMAMI_RELAY_MODE: mode,
      UMAMI_RELAY: config,
      UMAMI_UPSTREAM_URL: legacy,
      UMAMI_ALLOWED_UPSTREAM_ORIGINS: legacy,
      SITE_DB: sqliteSiteDb(db),
      ANALYTICS_WRITER: writer,
    },
    null,
    () => callback(request),
  );
}

const rows = () => db.prepare("SELECT * FROM analytics_buffer").all();
const send = () =>
  vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ cache: "ok" }),
  );

describe("analytics delivery", () => {
  it("keeps the existing destination until enabled, then isolates credentials and sessions", async () => {
    const fetcher = send();
    vi.stubGlobal("fetch", fetcher);
    await runtime("off", POST);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(legacy + "/api/send");
    fetcher.mockClear();
    expect((await runtime("mirror", POST)).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetcher.mock.calls) {
      const headers = new Headers(init.headers);
      expect(String(init.body)).not.toContain("redact-me");
      if (url === legacy + "/api/send") {
        expect(headers.has("authorization")).toBe(false);
        expect(headers.get("x-umami-cache")).toBe("signed.session");
      } else {
        expect(url).toBe(origin + "/api/collect");
        expect(headers.get("authorization")).toMatch(/^HMAC-SHA256 /);
        expect(headers.has("x-umami-cache")).toBe(false);
        expect(headers.get("x-analytics-ip")).toBe("192.0.2.111");
      }
    }
  });

  it("refuses an unsafe destination or another site without falling back", async () => {
    const fetcher = send();
    vi.stubGlobal("fetch", fetcher);
    for (const bad of [
      "",
      "{}",
      JSON.stringify({ origin: "http://unsafe.example", token }),
      JSON.stringify({ origin: origin + "/other", token }),
    ]) {
      expect((await runtime("primary", POST, site, bad)).status).toBe(503);
    }
    expect((await runtime("primary", POST, "other")).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("queues a failed delivery encrypted and replays once after recovery", async () => {
    const fetcher = send().mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    expect((await runtime("primary", POST)).status).toBe(202);
    expect(rows()).toHaveLength(1);
    for (const value of [
      token,
      "signed.session",
      "192.0.2.111",
      "example",
      "a test browser",
    ]) {
      expect(JSON.stringify(rows())).not.toContain(value);
    }
    const now = Date.now() + 8 * 60 * 60 * 1000;
    await Promise.all(
      [0, 1].map(() => runtime("primary", () => replayAnalytics(now))),
    );
    expect(rows()).toHaveLength(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [, init] = fetcher.mock.calls[1];
    expect(JSON.parse(String(init.body)).payload.url).toBe("/example");
    expect(String(init.body)).not.toContain("redact-me");
    expect(new Headers(init.headers).get("x-analytics-ip")).toBe("192.0.2.111");
    expect(new Headers(init.headers).has("x-umami-cache")).toBe(false);
    expect(init.redirect).toBe("manual");
  });

  it("retains retries, expires records after a day and never acknowledges a failed check", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    expect((await runtime("primary", POST, check)).status).toBe(502);
    expect(rows()).toHaveLength(0);
    await runtime("primary", () => recordUmamiEvent("sent"));
    expect(rows()).toHaveLength(1);
    await runtime("primary", () => replayAnalytics(Date.now() + 1));
    expect(rows()).toHaveLength(1);
    await runtime("off", () => replayAnalytics(Date.now() + 86_400_001));
    expect(rows()).toHaveLength(0);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("drops invalid events, refuses redirects and does not claim success if D1 is unavailable", async () => {
    const fetcher = send()
      .mockResolvedValueOnce(
        Response.json(
          { error: { message: "Website not found" } },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 422 }))
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://elsewhere.example" },
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const lookup = await runtime("primary", POST, check);
    expect(lookup.status).toBe(400);
    expect(await lookup.text()).toContain("Website not found");
    expect((await runtime("primary", POST)).status).toBe(422);
    expect(rows()).toHaveLength(0);
    db.exec("DROP TABLE analytics_buffer");
    expect((await runtime("primary", POST)).status).toBe(502);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("keeps the previous response during an outage and does not expose a failed relay URL", async () => {
    const fetcher = send().mockRejectedValueOnce(new Error(origin));
    vi.stubGlobal("fetch", fetcher);
    const response = await runtime("mirror", POST);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cache: "ok" });
    expect(rows()).toHaveLength(1);
    expect(fetcher.mock.calls[1][0]).toBe(legacy + "/api/send");
  });

  it("binds the body and forwarded metadata to a fresh signature for each attempt", async () => {
    const fetcher = send();
    vi.stubGlobal("fetch", fetcher);
    await runtime("primary", POST);
    await runtime("primary", POST);
    const signatures = new Set<string>();
    for (const [, init] of fetcher.mock.calls) {
      const headers = new Headers(init.headers);
      const auth = headers.get("authorization")!;
      expect(auth).not.toContain(token);
      const [stamp, nonce, mac] = auth.replace(/^HMAC-SHA256 /, "").split(".");
      expect(Math.abs(Date.now() / 1000 - Number(stamp))).toBeLessThan(10);
      const signed = [
        "v1",
        "POST",
        "/api/collect",
        stamp,
        nonce,
        "a test browser",
        "192.0.2.111",
        "signed.session",
        init.body,
      ].join("\n");
      expect(mac).toBe(
        createHmac("sha256", token).update(signed).digest("hex"),
      );
      signatures.add(nonce);
    }
    expect(signatures.size).toBe(2);
  });

  it("accepts a primary session and leaves the queue empty", async () => {
    const fetcher = send();
    vi.stubGlobal("fetch", fetcher);
    const response = await runtime("primary", POST);
    expect(await response.json()).toEqual({ cache: "ok" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(
      new Headers(fetcher.mock.calls[0][1].headers).get("x-umami-cache"),
    ).toBe("signed.session");
    expect(rows()).toHaveLength(0);
  });

  it("does not deliver modified ciphertext or accept new events beyond the queue bound", async () => {
    db.exec(
      "INSERT INTO analytics_buffer VALUES (1, 1000, 1000, 'invalid'),(8192, 1000, 1000, 'invalid')",
    );
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    await runtime("primary", () => replayAnalytics(2000));
    expect(fetcher).not.toHaveBeenCalled();
    expect((await runtime("primary", POST)).status).toBe(502);
    expect(rows()).toHaveLength(2);
  });
});

it("keeps the original id and time on service retries and never falls back to a public fetch", async () => {
  const network = send();
  vi.stubGlobal("fetch", network);
  const config = JSON.stringify({ origin, token, service: true });
  const writer = { fetch: send().mockRejectedValueOnce(new Error("offline")) };
  expect((await runtime("primary", POST, site, config, writer)).status).toBe(
    202,
  );
  await runtime(
    "primary",
    () => replayAnalytics(Date.now() + 3600000),
    site,
    config,
    writer,
  );
  expect(rows()).toHaveLength(0);
  const attempts = writer.fetch.mock.calls.map(([, init]) =>
    JSON.parse(String(init.body)),
  );
  expect(attempts).toHaveLength(2);
  expect(attempts[0].id).toBeTruthy();
  expect(attempts[0].created).toBeGreaterThan(0);
  expect(attempts[0]).toEqual(attempts[1]);
  expect(JSON.stringify(attempts)).not.toContain("signed.session");
  expect((await runtime("primary", POST, site, config)).status).toBe(202);
  expect(network).not.toHaveBeenCalled();
});
