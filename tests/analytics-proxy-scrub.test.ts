import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { POST, visitorAddress } from "@/routes/u.api.send";

import {
  joinAnalyticsUpstreamUrl,
  scrubSensitiveUrlSearch,
  scrubSensitiveAnalyticsBody,
} from "@/lib/analytics-proxy";

const paramValue = (urlOrPath: string, name: string) =>
  new URL(urlOrPath, "https://heyclau.de").searchParams.get(name);

describe("joinAnalyticsUpstreamUrl", () => {
  it("joins base and path with exactly one slash regardless of input slashes", () => {
    expect(joinAnalyticsUpstreamUrl("https://up.example/", "track")).toBe(
      "https://up.example/track",
    );
    expect(joinAnalyticsUpstreamUrl("https://up.example", "/track")).toBe(
      "https://up.example/track",
    );
  });
});

describe("scrubSensitiveUrlSearch", () => {
  it("redacts generic sensitive params while keeping the rest", () => {
    const out = scrubSensitiveUrlSearch(
      "https://heyclau.de/x?token=abc&q=1",
    ) as string;
    expect(paramValue(out, "token")).toBe("[redacted]");
    expect(paramValue(out, "q")).toBe("1");
  });

  it("preserves the relative form when the input was relative", () => {
    const out = scrubSensitiveUrlSearch("/x?email=a@b.com&page=2") as string;
    expect(out.startsWith("/x?")).toBe(true);
    expect(paramValue(out, "email")).toBe("[redacted]");
    expect(paramValue(out, "page")).toBe("2");
  });

  it("applies path-specific sensitive params (e.g. /brief/approve token)", () => {
    const out = scrubSensitiveUrlSearch("/brief/approve?token=xyz") as string;
    expect(paramValue(out, "token")).toBe("[redacted]");
  });

  it("returns the input unchanged when nothing is sensitive or not a string", () => {
    expect(scrubSensitiveUrlSearch("/x?q=1")).toBe("/x?q=1");
    // Non-string inputs pass straight through.
    expect(scrubSensitiveUrlSearch(42)).toBe(42);
  });
});

describe("scrubSensitiveAnalyticsBody", () => {
  it("scrubs the sensitive query in payload.url", () => {
    const body = JSON.stringify({ payload: { url: "/x?token=secret" } });
    const out = JSON.parse(scrubSensitiveAnalyticsBody(body)) as {
      payload: { url: string };
    };
    expect(paramValue(out.payload.url, "token")).toBe("[redacted]");
  });

  it("removes sensitive referrer query values and keeps campaign attribution", () => {
    const body = JSON.stringify({
      payload: {
        url: "/mcp?utm_source=github&utm_campaign=sponsor-preview",
        referrer: "https://example.com/return?code=secret",
      },
    });
    const { payload } = JSON.parse(scrubSensitiveAnalyticsBody(body));
    expect(paramValue(payload.url, "utm_campaign")).toBe("sponsor-preview");
    expect(paramValue(payload.referrer, "code")).toBe("[redacted]");
  });

  it("returns the body unchanged for clean urls, non-JSON, or missing payload", () => {
    const clean = JSON.stringify({ payload: { url: "/x?q=1" } });
    expect(scrubSensitiveAnalyticsBody(clean)).toBe(clean);
    expect(scrubSensitiveAnalyticsBody("not json")).toBe("not json");
    const noPayload = JSON.stringify({ foo: 1 });
    expect(scrubSensitiveAnalyticsBody(noPayload)).toBe(noPayload);
  });
});

describe("Umami collector proxy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("forwards the browser's signed session cache to the configured origin", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ cache: "next.session.token" }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://heyclau.de/u/api/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://heyclau.de",
        "x-umami-cache": "existing.session.token",
      },
      body: JSON.stringify({ type: "event", payload: { url: "/mcp" } }),
    });
    const response = await runWithCloudflareRuntime(
      request,
      {
        UMAMI_UPSTREAM_URL: "https://collector.example",
        UMAMI_ALLOWED_UPSTREAM_ORIGINS: "https://collector.example",
      },
      null,
      () => POST(request),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cache: "next.session.token" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://collector.example/api/send",
      expect.objectContaining({ redirect: "manual" }),
    );
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(options.headers).get("x-umami-cache")).toBe(
      "existing.session.token",
    );
  });

  it("names the visitor's address for the analytics host", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://heyclau.de/u/api/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://heyclau.de",
        "cf-connecting-ip": "203.0.113.7",
      },
      body: JSON.stringify({ type: "event", payload: { url: "/mcp" } }),
    });
    await runWithCloudflareRuntime(
      request,
      {
        UMAMI_UPSTREAM_URL: "https://collector.example",
        UMAMI_ALLOWED_UPSTREAM_ORIGINS: "https://collector.example",
      },
      null,
      () => POST(request),
    );
    const sent = new Headers(
      (fetchMock.mock.calls[0]?.[1] as RequestInit).headers,
    );
    expect(sent.get("cf-connecting-ip")).toBe("203.0.113.7");
    expect(sent.get("x-forwarded-for")).toBe("203.0.113.7");
  });

  it("takes the first forwarded address and refuses values that are not an IP", () => {
    const withHeaders = (headers: Record<string, string>) =>
      new Request("https://heyclau.de/u/api/send", { method: "POST", headers });
    expect(
      visitorAddress(
        withHeaders({ "x-forwarded-for": "2001:db8::1, 10.0.0.1" }),
      ),
    ).toBe("2001:db8::1");
    expect(
      visitorAddress(
        withHeaders({ "cf-connecting-ip": "unknown, 203.0.113.7" }),
      ),
    ).toBe(null);
    expect(visitorAddress(withHeaders({}))).toBe(null);
  });

  it("copies a placement event to its campaign's report site without the session token", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => Response.json({ cache: "t" }));
    vi.stubGlobal("fetch", fetchMock);
    const site = "11111111-2222-3333-4444-555555555555";
    const request = new Request("https://heyclau.de/u/api/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://heyclau.de",
        "x-umami-cache": "existing.session.token",
      },
      body: JSON.stringify({
        type: "event",
        payload: {
          website: "main-site",
          url: "/mcp",
          name: "sponsorship_impression",
          data: { campaign: "spring-launch", placement: "page" },
        },
      }),
    });
    const response = await runWithCloudflareRuntime(
      request,
      {
        UMAMI_UPSTREAM_URL: "https://collector.example",
        UMAMI_ALLOWED_UPSTREAM_ORIGINS: "https://collector.example",
        UMAMI_CAMPAIGN_REPORT_SITES: JSON.stringify({ "spring-launch": site }),
      },
      null,
      () => POST(request),
    );
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const bodies = fetchMock.mock.calls.map(
      (call) => JSON.parse((call[1] as RequestInit).body as string).payload,
    );
    const copy = bodies.find((payload) => payload.website === site);
    expect(copy).toEqual({ website: site, url: "/mcp", tag: "page" });
    const copyCall = fetchMock.mock.calls.find(
      (call) =>
        JSON.parse((call[1] as RequestInit).body as string).payload.website ===
        site,
    );
    expect(
      new Headers((copyCall?.[1] as RequestInit).headers).get("x-umami-cache"),
    ).toBe(null);
    expect(bodies.some((payload) => payload.website === "main-site")).toBe(
      true,
    );
  });

  it("still answers the visitor when the report copy fails", async () => {
    const site = "11111111-2222-3333-4444-555555555555";
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init: RequestInit) => {
        if (JSON.parse(init.body as string).payload.website === site)
          throw new Error("down");
        return Response.json({ cache: "t" });
      });
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://heyclau.de/u/api/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://heyclau.de",
      },
      body: JSON.stringify({
        type: "event",
        payload: {
          website: "main-site",
          url: "/mcp",
          name: "sponsorship_outbound_click",
          data: { campaign: "spring-launch", placement: "page" },
        },
      }),
    });
    const response = await runWithCloudflareRuntime(
      request,
      {
        UMAMI_UPSTREAM_URL: "https://collector.example",
        UMAMI_ALLOWED_UPSTREAM_ORIGINS: "https://collector.example",
        UMAMI_CAMPAIGN_REPORT_SITES: JSON.stringify({ "spring-launch": site }),
      },
      null,
      () => POST(request),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cache: "t" });
  });
});
