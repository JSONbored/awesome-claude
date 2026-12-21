import { describe, expect, it } from "vitest";
import { actionFor, performanceFields } from "@/lib/umami-actions";
import { siteCollectionBody } from "@/lib/umami-collection";

const site = "example";
const entry = "mcp/example";
const surface = "detail-command-center";
const context = {
  surface,
  entry,
  email: "private@example.com",
  value: "private",
};
const collect = (payload: object, type = "event") =>
  siteCollectionBody(
    JSON.stringify({ type, payload: { website: site, url: "/", ...payload } }),
    site,
  );

describe("product actions", () => {
  it.each([
    ["detail_copy_config", "config"],
    ["peek_copy_full", "full"],
    ["compare_copy_install", "install"],
    ["compare_drawer_snippet_copy", "config"],
    ["detail_mobile_copy", "config"],
    ["browse_card_copy_install", "config"],
  ])(
    "counts %s as a copy with a stable resource and variant",
    (event, variant) => {
      const action = actionFor(event, { ...context, variant: "config" })!;
      expect(action).toEqual({
        name: "content_copy",
        data: { entry, surface, variant },
      });
      expect(actionFor(action.name, action.data)).toEqual(action);
    },
  );

  it.each([
    ["detail_citation_open", { citation: "package" }, "content_download_click"],
    ["detail_citation_open", { citation: "repo" }, "content_source_click"],
    ["detail_citation_open", { citation: "docs" }, "content_docs_click"],
    [
      "detail_schema_link_click",
      { kind: "download" },
      "content_download_click",
    ],
    ["peek_source", {}, "content_source_click"],
    ["detail_docs_open", {}, "content_docs_click"],
    [
      "integrations_detail_install_copy_click",
      { integrationSlug: "shell" },
      "content_copy",
    ],
    [
      "sponsors_section_credit_click",
      { sponsorSlug: "example" },
      "partner_click",
    ],
    ["sponsors_section_inquiry_open_click", {}, "inquiry_open"],
    ["placement_form_open", { topic: "sponsorship" }, "inquiry_open"],
    ["inquiry_submitted", { surface: "advertise" }, "inquiry_submitted"],
    ["inquiry_submitted", { surface: "tools" }, "inquiry_submitted"],
    ["sponsor_kit_copy", {}, "sponsor_kit_copy"],
    ["sponsor_cta_click", { destination: "sponsor" }, "sponsor_cta_click"],
    ["sponsor_github_click", {}, "sponsor_github_click"],
    ["placement_email_copy", { topic: "tool" }, "placement_email_copy"],
    [
      "newsletter-subscribe",
      { pending: true, source: "footer" },
      "newsletter_signup",
    ],
    [
      "submit_success",
      { path: "gate", category: "mcp" },
      "submission_draft_ready",
    ],
  ] as const)(
    "keeps %s distinct and safe through both filters",
    (event, extra, name) => {
      const action = actionFor(event, { ...context, ...extra })!;
      expect(action.name).toBe(name);
      expect(collect(action)).not.toContain("private");
      expect(JSON.parse(collect(action)!).payload).toMatchObject(action);
    },
  );

  it("only attributes sponsorship links to known surfaces", () => {
    for (const source of [
      "entry",
      "category",
      "browse",
      "footer",
      "navigation",
      "page",
      "private",
    ]) {
      const action = actionFor("sponsor_cta_click", {
        ...context,
        destination: "advertise",
        surface: source,
      });
      expect(action?.data).toEqual({
        destination: "advertise",
        surface: source === "private" ? "page" : source,
      });
    }
    expect(
      actionFor("sponsor_cta_click", { destination: "private" }),
    ).toBeNull();
    expect(actionFor("sponsor_kit_copy", context)?.data).toEqual({});
  });

  it.each(["sponsorship_impression", "sponsorship_outbound_click"])(
    "keeps campaign attribution for %s",
    (name) => {
      const data = { placement: "brief", campaign: "spring-launch" };
      expect(actionFor(name, { ...context, ...data })).toEqual({ name, data });
      expect(actionFor(name, { ...data, placement: "other" })).toBeNull();
    },
  );

  it.each([
    "web-vital",
    "detail_copy_tab_select",
    "app_shell_nav_click",
    "advertise_page_submit_click",
    "sponsors_section_submit_click",
    "ai-referral",
    "unknown",
    "constructor",
  ])("drops %s without creating a pageview", (name) => {
    expect(collect({ name, data: context })).toBeNull();
  });

  it("rejects malformed or sensitive input", () => {
    expect(
      actionFor("detail_copy_full", { entry: "mcp/secret?token=123" }),
    ).toBeNull();
    expect(
      actionFor("sponsorship_outbound_click", {
        campaign: "private@example.com",
        placement: "page",
      }),
    ).toBeNull();
    expect(collect({ url: "/brief/approve/?token=private" })).toBeNull();
    expect(collect({ url: "https://example.com" })).toBeNull();
    expect(collect({ name: 7 })).toBeNull();
    expect(collect({}, "identify")).toBeNull();
    expect(siteCollectionBody("malformed", site)).toBeNull();
  });

  it("keeps pageviews and campaign labels without search text, identities or referral paths", () => {
    const page = collect({
      url: "/mcp?q=private&utm_source=brief&utm_medium=email&utm_term=user@example.com#private",
      referrer: "https://news.example/private?token=private",
      data: context,
      id: "private",
    });
    expect(JSON.parse(page!).payload).toEqual({
      website: site,
      url: "/mcp?utm_source=brief&utm_medium=email",
      referrer: "https://news.example/",
    });
    expect(
      JSON.parse(collect({ referrer: "/entry/mcp/example?q=private" })!).payload
        .referrer,
    ).toBe("/entry/mcp/example");
    expect(
      JSON.parse(collect({ referrer: "/brief/approve?token=private" })!).payload
        .referrer,
    ).toBe("");
    expect(collect({ website: "check" })).toContain("check");
  });

  it("emits native metrics at the top level, preserving zeros and unitless CLS", () => {
    const metrics = { lcp: 2041.5, inp: 0, cls: 0.003, fcp: 1213, ttfb: 232 };
    expect(
      JSON.parse(
        collect({ ...metrics, name: "ignored", data: context }, "performance")!,
      ),
    ).toEqual({
      type: "performance",
      payload: { website: site, url: "/", referrer: "", ...metrics },
    });
    expect(
      performanceFields({
        cls: 0,
        lcp: Infinity,
        inp: -1,
        fcp: "5",
        ttfb: NaN,
      }),
    ).toEqual({ cls: 0 });
    expect(collect({ lcp: 60001, cls: 101 }, "performance")).toBeNull();
  });
});
