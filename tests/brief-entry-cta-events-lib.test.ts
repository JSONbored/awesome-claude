import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BriefSections } from "@/components/brief-sections";
import { unavailableBriefLinks } from "@/lib/brief-issues-lib";
import { buildBriefStory } from "@/lib/brief-story-lib";
import {
  BRIEF_HUB_SURFACE,
  BRIEF_ISSUE_SURFACE,
  briefEntryAnalyticsEvent,
  briefHubEntryAnalyticsData,
  briefHubIssueAnalyticsData,
  briefHubIssueAnalyticsEvent,
  briefHubLatestIssueAnalyticsData,
  briefHubLatestIssueAnalyticsEvent,
  briefHubStaticIssueAnalyticsData,
  briefHubStaticIssueAnalyticsEvent,
  briefIssueEntryAnalyticsData,
  briefIssueHubAnalyticsData,
  briefIssueHubAnalyticsEvent,
  parseBriefEntryRef,
  briefHubIssueDestination,
  briefIssueHubDestination,
} from "@/lib/brief-entry-cta-events-lib";

describe("Brief archive sections", () => {
  it("preserves historical titles without linking retired listings or closed roles", () => {
    const sections = {
      newEntries: [
        {
          title: "Former lead",
          url: "/entry/mcp/old",
          sourceUrls: ["https://example.org/old"],
        },
        { title: "Former addition", url: "/entry/skills/old/" },
        { title: "Available", url: "/entry/skills/current" },
      ],
      sourceBacked: [
        {
          title: "Former pick",
          url: "https://heyclau.de/entry/mcp/removed?ref=brief",
        },
        { title: "External", url: "https://example.org/entry/mcp/external" },
      ],
      jobs: [
        { title: "Past role", url: "https://heyclau.de/jobs/closed" },
        { title: "Current role", url: "/jobs/current" },
      ],
    };
    const unavailable = unavailableBriefLinks(
      buildBriefStory({ sections }),
      [{ category: "skills", slug: "current" }],
      [{ slug: "current" }],
      "https://heyclau.de",
    );
    expect(unavailable).toHaveLength(4);
    const html = renderToStaticMarkup(
      createElement(BriefSections, { issueNumber: 30, sections, unavailable }),
    );
    for (const item of Object.values(sections).flat()) {
      expect(html).toContain(item.title);
      if (unavailable.includes(item.url)) expect(html).not.toContain(item.url);
      else expect(html).toContain(`href="${item.url}"`);
    }
    expect(html).not.toContain("https://example.org/old");
    expect(html).toContain('href="/browse"');
    expect(html).toContain('href="/jobs"');
    expect(html).not.toContain('href=""');
    expect(sections.newEntries[0].url).toBe("/entry/mcp/old");
  });

  it("renders a saved job link and still displays older issues without a jobs section", () => {
    const render = (
      sections: Parameters<typeof BriefSections>[0]["sections"],
    ) =>
      renderToStaticMarkup(
        createElement(BriefSections, { issueNumber: 30, sections }),
      );
    const current = render({
      jobs: [
        {
          title: "Agent Engineer",
          url: "https://heyclau.de/jobs/agent-engineer",
        },
      ],
    });
    expect(current).toContain("Jobs from this issue");
    expect(current).toContain('href="https://heyclau.de/jobs/agent-engineer"');

    const older = render({
      newEntries: [{ title: "Existing entry", url: "/entry/mcp/example" }],
    });
    expect(older).toContain("Existing entry");
    expect(older).not.toContain("Jobs from this issue");
  });
});

describe("brief entry cta events lib", () => {
  it("parses brief entry refs from paths and slugs", () => {
    expect(parseBriefEntryRef("mcp/browser")).toBe("mcp/browser");
    expect(parseBriefEntryRef("/entry/skills/demo")).toBe("skills/demo");
    expect(parseBriefEntryRef("https://heyclau.de/entry/agents/foo")).toBe(
      "agents/foo",
    );
    expect(parseBriefEntryRef("invalid")).toBeNull();
  });

  it("builds privacy-light brief hub entry egress analytics", () => {
    expect(briefEntryAnalyticsEvent()).toBe("brief_entry_click");
    expect(
      briefHubEntryAnalyticsData("mcp/browser", "new-entries", 0, 6),
    ).toEqual({
      entry: "mcp/browser",
      surface: BRIEF_HUB_SURFACE,
      sectionId: "new-entries",
      rowIndex: 0,
      rowCount: 6,
    });
  });

  it("builds privacy-light brief issue entry egress analytics", () => {
    expect(
      briefIssueEntryAnalyticsData("skills/demo", "sourceBacked", 2, 5, 12),
    ).toEqual({
      entry: "skills/demo",
      surface: BRIEF_ISSUE_SURFACE,
      sectionId: "sourceBacked",
      rowIndex: 2,
      rowCount: 5,
      issueNumber: 12,
    });
  });

  it("builds privacy-light brief hub and issue navigation analytics", () => {
    expect(briefIssueHubAnalyticsEvent()).toBe("brief_issue_hub_click");
    expect(briefIssueHubAnalyticsData(12, "breadcrumb")).toEqual({
      surface: BRIEF_ISSUE_SURFACE,
      issueNumber: 12,
      source: "breadcrumb",
    });
    expect(briefIssueHubAnalyticsData(null, "not-found")).toEqual({
      surface: BRIEF_ISSUE_SURFACE,
      issueNumber: null,
      source: "not-found",
    });
    expect(briefHubIssueAnalyticsEvent()).toBe("brief_hub_issue_click");
    expect(briefHubIssueAnalyticsData(8, 1, 12)).toEqual({
      surface: BRIEF_HUB_SURFACE,
      issueNumber: 8,
      rowIndex: 1,
      issueCount: 12,
    });
    expect(briefHubLatestIssueAnalyticsEvent()).toBe(
      "brief_hub_latest_issue_click",
    );
    expect(briefHubLatestIssueAnalyticsData(12, 18)).toEqual({
      surface: BRIEF_HUB_SURFACE,
      issueNumber: 12,
      entryCount: 18,
    });
    expect(briefHubStaticIssueAnalyticsEvent()).toBe(
      "brief_hub_static_issue_click",
    );
    expect(briefHubStaticIssueAnalyticsData(10, 2, 5)).toEqual({
      surface: BRIEF_HUB_SURFACE,
      issueNumber: 10,
      rowIndex: 2,
      issueCount: 5,
    });
  });

  it("maps brief hub and issue destinations", () => {
    expect(briefHubIssueDestination(12)).toEqual({
      to: "/brief/$number",
      params: { number: "12" },
    });
    expect(briefHubIssueDestination("")).toBeNull();
    expect(briefIssueHubDestination("brief")).toEqual({ to: "/brief" });
    expect(briefIssueHubDestination("unknown")).toBeNull();
  });
});
