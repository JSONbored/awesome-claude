import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import {
  analyticsEventSite,
  isDataCentreNetwork,
  requestNetwork,
} from "@/lib/visitor-network-lib";
import { POST } from "@/routes/u.api.send";

const SITE = "b734c138-2949-4527-9160-7fe5d0e81121";
const CHECK_SITE = "3446f1ff-7878-419e-99b3-53061d2883db";

function send(cf: unknown, website: string) {
  const request = new Request("https://heyclau.de/u/api/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://heyclau.de",
    },
    body: JSON.stringify({ type: "event", payload: { website, url: "/mcp" } }),
  });
  if (cf) Object.defineProperty(request, "cf", { value: cf });
  return runWithCloudflareRuntime(
    request,
    {
      UMAMI_UPSTREAM_URL: "https://collector.example",
      UMAMI_ALLOWED_UPSTREAM_ORIGINS: "https://collector.example",
      UMAMI_WEBSITE_ID: SITE,
    },
    null,
    () => POST(request),
  );
}

describe("isDataCentreNetwork", () => {
  it("knows hosting providers by number and by name", () => {
    expect(isDataCentreNetwork({ asn: 132203, organization: "" })).toBe(true);
    expect(
      isDataCentreNetwork({ asn: 16509, organization: "Amazon.com, Inc." }),
    ).toBe(true);
    expect(
      isDataCentreNetwork({
        asn: 64512,
        organization: "Alibaba (US) Technology Co., Ltd.",
      }),
    ).toBe(true);
    expect(
      isDataCentreNetwork({ asn: null, organization: "HUAWEI CLOUDS" }),
    ).toBe(true);
    expect(
      isDataCentreNetwork({ asn: null, organization: "UAB code200" }),
    ).toBe(true);
  });

  it("leaves home, mobile, office and consumer VPN networks alone", () => {
    for (const organization of [
      "Comcast Cable Communications, LLC",
      "Deutsche Telekom AG",
      "CHINA UNICOM China169 Backbone",
      "Verizon Business",
      "M247 Europe SRL",
      "Datacamp Limited",
      "Google LLC",
      "",
    ]) {
      expect(isDataCentreNetwork({ asn: 64512, organization })).toBe(false);
    }
    expect(isDataCentreNetwork({ asn: null, organization: "" })).toBe(false);
  });
});

describe("requestNetwork", () => {
  it("reads Cloudflare's network fields and ignores malformed ones", () => {
    const request = new Request("https://heyclau.de/");
    expect(requestNetwork(request)).toEqual({ asn: null, organization: "" });
    expect(requestNetwork(null)).toEqual({ asn: null, organization: "" });
    Object.defineProperty(request, "cf", {
      value: { asn: "16509", asOrganization: 7 },
    });
    expect(requestNetwork(request)).toEqual({ asn: null, organization: "" });
    const good = new Request("https://heyclau.de/");
    Object.defineProperty(good, "cf", {
      value: { asn: 16509, asOrganization: "Amazon" },
    });
    expect(requestNetwork(good)).toEqual({
      asn: 16509,
      organization: "Amazon",
    });
  });
});

describe("analyticsEventSite", () => {
  it("returns the named site, or null", () => {
    expect(
      analyticsEventSite(JSON.stringify({ payload: { website: SITE } })),
    ).toBe(SITE);
    expect(
      analyticsEventSite(JSON.stringify({ payload: { website: 3 } })),
    ).toBeNull();
    expect(analyticsEventSite("null")).toBeNull();
    expect(analyticsEventSite("not json")).toBeNull();
  });
});

describe("analytics relay and hosting networks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("records nothing for a crawler on a hosting network", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ cache: "t" }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await send(
      { asn: 132203, asOrganization: "Tencent Building" },
      SITE,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ beep: "boop" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records a visitor on an ordinary network", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ cache: "t" }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await send(
      { asn: 7922, asOrganization: "Comcast Cable" },
      SITE,
    );
    expect(await response.json()).toEqual({ cache: "t" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("records a visitor when Cloudflare names no network", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ cache: "t" }));
    vi.stubGlobal("fetch", fetchMock);
    await send(null, SITE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lets the collection check through from a hosted runner", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ cache: "t" }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await send(
      { asn: 8075, asOrganization: "Microsoft Corporation" },
      CHECK_SITE,
    );
    expect(await response.json()).toEqual({ cache: "t" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
