import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getApiRouteDefinition } from "../apps/web/src/lib/api/contracts";
import { POST } from "../apps/web/src/routes/api/public/newsletter/unsubscribe";
import { Route as confirmationRoute } from "../apps/web/src/routes/api/public/newsletter/confirm";
import {
  signConfirmToken,
  verifyConfirmToken,
} from "../apps/web/src/lib/newsletter-token-lib";
import { DEFAULT_RESEND_FROM } from "../apps/web/src/lib/newsletter-send.server";

const WEBHOOK_URL = "https://heyclau.de/api/public/newsletter/unsubscribe";

const globalWithEnv = globalThis as typeof globalThis & { __env__?: unknown };
const { handlers } = (
  confirmationRoute as {
    options: {
      server: {
        handlers: Record<
          "GET" | "POST",
          (args: { request: Request }) => Promise<Response>
        >;
      };
    };
  }
).options.server;

function unsubscribeRequest(body: unknown) {
  return new Request(WEBHOOK_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://heyclau.de",
      "cf-connecting-ip": "203.0.113.10",
    },
    body: JSON.stringify(body),
  });
}

describe("newsletter unsubscribe route", () => {
  beforeEach(() => {
    globalWithEnv.__env__ = {
      RESEND_API_KEY: "resend-key",
      RESEND_SEGMENT_ID: "seg-general",
      NEWSLETTER_CONFIRM_SECRET: "test-confirm-secret",
    };
  });

  afterEach(() => {
    delete globalWithEnv.__env__;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("registers a durable Cloudflare rate-limit binding", () => {
    expect(
      getApiRouteDefinition("newsletter.unsubscribe").rateLimit,
    ).toMatchObject({
      scope: "newsletter-unsubscribe",
      limit: 15,
      windowMs: 60_000,
      binding: "API_STRICT_RATE_LIMIT",
    });
  });

  it("returns 429 before upstream fetch when the Cloudflare binding denies", async () => {
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    globalWithEnv.__env__ = {
      RESEND_API_KEY: "resend-key",
      RESEND_SEGMENT_ID: "seg-general",
      API_STRICT_RATE_LIMIT: {
        limit: async () => ({ success: false }),
      },
    };

    const response = await POST(
      unsubscribeRequest({ email: "user@example.com" }),
    );

    expect(response.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns provider_error when upstream calls fail with network errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("network down"))),
    );

    const response = await POST(
      unsubscribeRequest({ email: "user@example.com" }),
    );
    const body = (await response.json()) as { error?: { code?: string } };

    expect(response.status).toBe(502);
    expect(body.error?.code).toBe("provider_error");
  });

  it("emails a signed request and only removes a contact after an explicit valid confirmation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "email-receipt" }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      unsubscribeRequest({ email: "user@example.com", segments: ["all"] }),
    );
    expect(await response.json()).toEqual({ ok: true, pending: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({ method: "POST" }),
    );
    const email = JSON.parse(fetchMock.mock.calls[0][1].body) as {
      text: string;
    };
    const confirmationUrl = email.text.match(/https:\/\/[^\s]+/)?.[0] ?? "";
    const token = new URL(confirmationUrl).searchParams.get("token") ?? "";
    expect(
      await verifyConfirmToken("test-confirm-secret", token, Date.now()),
    ).toMatchObject({
      email: "user@example.com",
      segments: ["all"],
      action: "unsubscribe",
    });

    const prompt = await handlers.GET({
      request: new Request(confirmationUrl),
    });
    expect(await prompt.text()).toContain("Confirm unsubscribe");
    expect(prompt.headers.get("referrer-policy")).toBe("no-referrer");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const confirm = (value: string) =>
      handlers.POST({
        request: new Request(confirmationUrl, {
          method: "POST",
          body: new URLSearchParams({ token: value }),
        }),
      });
    expect((await confirm("invalid-token")).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await confirm(token)).status).toBe(200);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "https://api.resend.com/contacts/user%40example.com/segments/seg-general",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect((await confirm(token)).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("leaves the General segment alone when a specific stream has no email mapping", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await POST(
      unsubscribeRequest({ email: "user@example.com", segments: ["unknown"] }),
    );
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the verified sender for a first subscription welcome email", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "new-contact" }))
      .mockResolvedValueOnce(Response.json({ id: "welcome-receipt" }));
    vi.stubGlobal("fetch", fetchMock);
    const token = await signConfirmToken("test-confirm-secret", {
      email: "new@example.com",
      segments: [],
      source: "brief",
      exp: Date.now() + 60_000,
    });

    const response = await handlers.POST({
      request: new Request("https://heyclau.de/api/public/newsletter/confirm", {
        method: "POST",
        body: new URLSearchParams({ token }),
      }),
    });

    expect(await response.text()).toContain("You're subscribed");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://api.resend.com/contacts",
      "https://api.resend.com/emails",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      from: DEFAULT_RESEND_FROM,
      to: "new@example.com",
    });
  });
});
