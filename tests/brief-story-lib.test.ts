import { describe, expect, it } from "vitest";

import {
  MAX_PICKS,
  briefStoryIntro,
  buildBriefStory,
  joinTitles,
  storyCategoryLabel,
  type BriefStoryPayloadItem,
} from "../apps/web/src/lib/brief-story-lib";

function entry(
  overrides: Partial<BriefStoryPayloadItem> = {},
): BriefStoryPayloadItem {
  return {
    key: "mcp:demo",
    title: "Demo",
    url: "https://heyclau.de/entry/mcp/demo",
    category: "mcp",
    description: "A demo entry.",
    dateAdded: "2026-12-08",
    sourceUrls: ["https://github.com/example/demo"],
    safetyNotesCount: 1,
    privacyNotesCount: 0,
    packageVerified: false,
    ...overrides,
  };
}

describe("buildBriefStory", () => {
  it("leads with a source-backed MCP server over an earlier guide", () => {
    const story = buildBriefStory({
      summary: { totalEntries: 1464 },
      sections: {
        newEntries: [
          entry({
            key: "guides:g",
            title: "Guide",
            url: "/entry/guides/g",
            category: "guides",
          }),
          entry({ key: "mcp:m", title: "Server", url: "/entry/mcp/m" }),
        ],
      },
    });
    expect(story.lead?.title).toBe("Server");
    expect(story.fresh.map((item) => item.title)).toEqual(["Guide"]);
    expect(story.newCount).toBe(2);
    expect(story.totalEntries).toBe(1464);
    expect(story.headline).toBe("New this week: Server, Guide");
  });

  it("falls back to the first new entry when nothing preferred is source-backed", () => {
    const story = buildBriefStory({
      sections: {
        newEntries: [
          entry({
            title: "Rule",
            url: "/entry/rules/r",
            category: "rules",
            sourceUrls: [],
          }),
          entry({
            title: "Unsourced MCP",
            url: "/entry/mcp/u",
            sourceUrls: ["http://insecure.example"],
          }),
        ],
      },
    });
    expect(story.lead?.title).toBe("Rule");
    expect(story.lead?.sourceUrl).toBe("");
    expect(story.fresh[0].sourceBacked).toBe(false);
  });

  it("drops entries repeated across sections and keeps the first placement", () => {
    const shared = entry({
      title: "Shared",
      url: "https://heyclau.de/entry/mcp/shared",
    });
    const story = buildBriefStory({
      sections: {
        newEntries: [shared],
        sourceBacked: [
          shared,
          entry({
            title: "Older",
            url: "/entry/mcp/older",
            dateAdded: "2026-11-30",
          }),
        ],
        saferInstalls: [
          entry({
            title: "Installable",
            url: "/entry/mcp/inst",
            dateAdded: "2026-12-01",
          }),
        ],
        notableChanges: [shared],
      },
    });
    expect(story.lead?.title).toBe("Shared");
    expect(story.picks.map((item) => item.title)).toEqual([
      "Installable",
      "Older",
    ]);
    expect(story.picks[0].tags).toContain("Clear install path");
  });

  it("caps recent picks and sorts them newest first", () => {
    const sourceBacked = Array.from({ length: MAX_PICKS + 3 }, (_, index) =>
      entry({
        title: `Pick ${index}`,
        url: `/entry/mcp/p${index}`,
        dateAdded: `2026-11-${String(10 + index).padStart(2, "0")}`,
      }),
    );
    const story = buildBriefStory({ sections: { sourceBacked } });
    expect(story.picks).toHaveLength(MAX_PICKS);
    expect(story.picks[0].title).toBe(`Pick ${MAX_PICKS + 2}`);
    expect(story.lead).toBeNull();
    expect(story.headline.startsWith("Worth a look this week: ")).toBe(true);
  });

  it("ignores malformed rows and tolerates missing payloads", () => {
    const story = buildBriefStory({
      sections: {
        newEntries: [
          undefined as never,
          entry({ title: "" }),
          entry({ url: "" }),
          entry({ title: "  Kept  " }),
        ],
      },
    });
    expect(story.lead?.title).toBe("Kept");
    expect(buildBriefStory(null).headline).toBe("A quiet week on HeyClaude");
    expect(
      buildBriefStory({ summary: { totalEntries: Number.NaN } }).totalEntries,
    ).toBe(0);
  });

  it("orders reader-facing tags", () => {
    const story = buildBriefStory({
      sections: {
        newEntries: [entry({ packageVerified: true, privacyNotesCount: 2 })],
      },
    });
    expect(story.lead?.tags).toEqual([
      "Verified package",
      "Source-backed",
      "Safety & privacy notes",
    ]);
  });

  it("keeps jobs separate from directory picks", () => {
    const story = buildBriefStory({
      sections: {
        jobs: [
          {
            title: "Agent Engineer",
            url: "https://heyclau.de/jobs/agent-engineer",
          },
        ],
      },
    });
    expect(story.jobs.map((item) => item.title)).toEqual(["Agent Engineer"]);
    expect(story.lead).toBeNull();
  });
});

describe("joinTitles", () => {
  it("fits titles into a budget and counts the rest", () => {
    expect(joinTitles([], 40)).toBe("");
    expect(joinTitles(["A very long title that exceeds the budget"], 10)).toBe(
      "A very long title that exceeds the budget",
    );
    expect(joinTitles(["One", "Two", "Three"], 40)).toBe("One, Two, Three");
    expect(joinTitles(["Alpha", "Beta", "Gamma", "Delta"], 20)).toBe(
      "Alpha, Beta + 2 more",
    );
  });
});

describe("briefStoryIntro", () => {
  it("names the lead and counts what follows", () => {
    const story = buildBriefStory({
      sections: {
        newEntries: [
          entry({ title: "Server" }),
          entry({ title: "Second", url: "/entry/mcp/two" }),
        ],
        sourceBacked: [entry({ title: "Pick", url: "/entry/mcp/pick" })],
      },
    });
    expect(briefStoryIntro(story)).toBe(
      "Two new additions this week, led by Server. Below them: 1 recent pick with source you can check before you install.",
    );
  });

  it("handles single, empty and pick-only weeks", () => {
    expect(
      briefStoryIntro(buildBriefStory({ sections: { newEntries: [entry()] } })),
    ).toBe("One new addition this week: Demo.");
    expect(briefStoryIntro(buildBriefStory({}))).toBe(
      "Nothing new landed in the directory this week.",
    );
    expect(
      briefStoryIntro(
        buildBriefStory({
          sections: { sourceBacked: [entry(), entry({ url: "/entry/mcp/b" })] },
        }),
      ),
    ).toBe(
      "Nothing new landed in the directory this week. Below that: 2 recent picks with source you can check before you install.",
    );
    const many = Array.from({ length: 12 }, (_, i) =>
      entry({ title: `E${i}`, url: `/entry/mcp/e${i}` }),
    );
    expect(
      briefStoryIntro(buildBriefStory({ sections: { newEntries: many } })),
    ).toContain("12 new additions");
  });
});

describe("storyCategoryLabel", () => {
  it("labels known categories and title-cases unknown ones without prototype keys", () => {
    expect(storyCategoryLabel("mcp")).toBe("MCP server");
    expect(storyCategoryLabel("constructor")).toBe("Constructor");
    expect(storyCategoryLabel("")).toBe("");
  });
});
