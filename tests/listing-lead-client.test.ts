import { afterEach, describe, expect, it, vi } from "vitest";

import { listingLeadError, submitListingLead } from "@/lib/listing-lead-client";

const originalFetch = globalThis.fetch;

const samplePayload = {
  kind: "tool" as const,
  tierInterest: "featured" as const,
  contactName: "Ada Lovelace",
  contactEmail: "ada@example.com",
  companyName: "Analytical Engines",
  listingTitle: "Claude Workflow Studio",
  websiteUrl: "https://example.com",
  message: "Interested in a featured listing.",
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("submitListingLead", () => {
  it.each([
    [{ contactName: "  " }, "contact name"],
    [{ contactEmail: "reader@studio" }, "full domain"],
    [{ companyName: "x".repeat(161) }, "company or project"],
    [{ listingTitle: " " }, "title"],
    [{ websiteUrl: "http://example.org" }, "public HTTPS"],
    [{ websiteUrl: "https://example.org/" + "a".repeat(2048) }, "2,048"],
    [{ message: "x".repeat(4012) }, "12 characters"],
    [{ message: "x".repeat(4001) }, "1 character."],
    [{ kind: "claim" as const, websiteUrl: "" }, "proof link"],
    [
      { kind: "job" as const, applyUrl: "http://example.org/apply" },
      "application page",
    ],
    [{ kind: "job" as const, contactName: "x".repeat(121) }, "company name"],
  ] as const)(
    "explains invalid field %# without sending",
    async (changes, needle) => {
      globalThis.fetch = vi.fn();
      const result = await submitListingLead({
        ...samplePayload,
        ...changes,
      }).catch(listingLeadError);
      expect(result).toContain(needle);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    },
  );

  it("keeps the complete message at the boundary and handles throttling", async () => {
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 429 }));
    const data = {
      ...samplePayload,
      kind: "job" as const,
      applyUrl: "https://example.org/apply",
      message: "x".repeat(4000),
    };
    expect(await submitListingLead(data).catch(listingLeadError)).toContain(
      "try again later",
    );
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/listing-leads",
      expect.objectContaining({ body: JSON.stringify(data) }),
    );
  });

  it("never displays raw server or network errors", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response("private response", { status: 503 }),
    );
    expect(
      await submitListingLead(samplePayload).catch(listingLeadError),
    ).toContain("still in this tab");
    expect(listingLeadError(new Error("private response"))).not.toContain(
      "private response",
    );
  });

  it("posts the lead payload to the listing-leads API", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    globalThis.fetch = fetchMock as typeof fetch;

    const response = await submitListingLead(samplePayload);

    expect(response.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledWith("/api/listing-leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(samplePayload),
    });
  });

  it("throws when the listing-leads API returns a non-OK status", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response(null, { status: 429 }),
    ) as typeof fetch;

    await expect(submitListingLead(samplePayload)).rejects.toThrow(
      "Lead intake returned 429",
    );
  });
});
