import { describe, expect, it } from "vitest";

import {
  FRESH_CARDS,
  MONTHS,
  absolute,
  briefPreheader,
  briefSubject,
  buildBriefEmail,
  categoryLabel,
  escapeHtml,
  freshHtml,
  leadHtml,
  pickRowHtml,
  shortDate,
  statsHtml,
  truncate,
} from "../apps/web/src/lib/brief-email-lib";
import {
  buildBriefStory,
  type BriefStoryPayloadItem,
} from "../apps/web/src/lib/brief-story-lib";

const siteUrl = "https://heyclau.de";
const plain = (href: string) => absolute(href, siteUrl);

function entry(
  overrides: Partial<BriefStoryPayloadItem> = {},
): BriefStoryPayloadItem {
  return {
    key: "mcp:demo",
    title: "Demo Entry",
    url: "/entry/mcp/demo",
    category: "mcp",
    description: "A useful MCP server for weekly brief rendering.",
    dateAdded: "2026-12-08",
    sourceUrls: ["https://github.com/example/demo"],
    safetyNotesCount: 1,
    ...overrides,
  };
}

function storyItem(overrides: Partial<BriefStoryPayloadItem> = {}) {
  const story = buildBriefStory({
    sections: { newEntries: [entry(overrides)] },
  });
  if (!story.lead) throw new Error("expected a lead");
  return story.lead;
}

describe("helpers", () => {
  it("escapes HTML metacharacters", () => {
    expect(escapeHtml(`Tom & "Jerry" <script>`)).toBe(
      "Tom &amp; &quot;Jerry&quot; &lt;script&gt;",
    );
  });

  it("resolves relative and absolute urls", () => {
    expect(absolute("", siteUrl)).toBe(siteUrl);
    expect(absolute("https://example.com/x", siteUrl)).toBe(
      "https://example.com/x",
    );
    expect(absolute("/entry/mcp/demo", siteUrl)).toBe(
      `${siteUrl}/entry/mcp/demo`,
    );
    expect(absolute("entry/mcp/demo", siteUrl)).toBe(
      `${siteUrl}/entry/mcp/demo`,
    );
  });

  it("labels categories without leaking prototype keys", () => {
    expect(categoryLabel("mcp")).toBe("MCP server");
    expect(categoryLabel("constructor")).toBe("Constructor");
    expect(categoryLabel()).toBe("");
  });

  it("formats short dates and rejects invalid ones", () => {
    expect(MONTHS).toHaveLength(12);
    expect(shortDate("2026-06-19")).toBe("Jun 19");
    expect(shortDate("2026-01-08")).toBe("Jan 8");
    expect(shortDate("not-a-date")).toBe("");
    expect(shortDate(undefined)).toBe("");
    expect(shortDate("2026-13-40")).toBe("");
  });

  it("truncates on a word boundary", () => {
    expect(truncate("short text")).toBe("short text");
    const result = truncate(
      "Claude workflow briefs should stay readable in email clients",
      40,
    );
    expect(result.endsWith("…")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(41);
  });
});

describe("blocks", () => {
  it("renders the lead with escaped copy, tags, the entry button and the source link", () => {
    const html = leadHtml(
      storyItem({
        title: "Escaped <MCP>",
        description: "Runs <scripts> safely",
        packageVerified: true,
      }),
      plain,
    );
    expect(html).toContain("Pick of the week · MCP server · added Dec 8");
    expect(html).toContain("Escaped &lt;MCP&gt;");
    expect(html).toContain("Runs &lt;scripts&gt; safely");
    expect(html).toContain("Verified package");
    expect(html).toContain(`href="${siteUrl}/entry/mcp/demo"`);
    expect(html).toContain('href="https://github.com/example/demo"');
    expect(html).not.toContain("<script>");
  });

  it("omits source links and descriptions that are absent", () => {
    const item = storyItem({ sourceUrls: [], description: "" });
    expect(leadHtml(item, plain)).not.toContain("View source");
    expect(freshHtml(item, plain)).not.toContain("source ↗");
    expect(pickRowHtml(item, 0, plain)).not.toContain(" — ");
  });

  it("numbers compact rows from one", () => {
    const html = pickRowHtml(storyItem(), 8, plain);
    expect(html).toContain(">09<");
  });

  it("shows the directory size only when known", () => {
    const withTotal = statsHtml(
      buildBriefStory({ summary: { totalEntries: 1464 } }),
    );
    expect(withTotal).toContain("1,464");
    expect(statsHtml(buildBriefStory({}))).not.toContain("in the directory");
  });
});

describe("briefSubject", () => {
  it("names what shipped and the issue", () => {
    const story = buildBriefStory({
      sections: {
        newEntries: [
          entry({ title: "Car Listing Check MCP" }),
          entry({ title: "punchtape", url: "/entry/skills/p" }),
        ],
      },
    });
    expect(briefSubject(story, 30)).toBe(
      "Car Listing Check MCP, punchtape — HeyClaude Brief #30",
    );
    expect(briefSubject(story, 30, true)).toBe(
      "[Review] Car Listing Check MCP, punchtape — HeyClaude Brief #30",
    );
    expect(briefSubject(buildBriefStory({}), 0)).toBe(
      "HeyClaude Weekly Brief: a quiet week",
    );
  });
});

describe("buildBriefEmail", () => {
  const payload = {
    summary: { totalEntries: 1464 },
    note: "",
    sections: {
      newEntries: Array.from({ length: FRESH_CARDS + 3 }, (_, index) =>
        entry({
          title: `New ${index}`,
          url: `/entry/mcp/new-${index}`,
          key: `mcp:new-${index}`,
        }),
      ),
      sourceBacked: [
        entry({
          title: "Backed",
          url: "/entry/skills/backed",
          category: "skills",
        }),
      ],
      saferInstalls: [entry({ title: "New 0", url: "/entry/mcp/new-0" })],
      notableChanges: [entry({ title: "New 1", url: "/entry/mcp/new-1" })],
    },
  };

  it("tags same-origin audience links and leaves outside links untouched", () => {
    const email = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
      number: 30,
    });
    expect(email.html).toContain(
      `${siteUrl}/entry/mcp/new-0?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=weekly-brief-2026-12-09`,
    );
    expect(email.html).toContain('href="https://github.com/example/demo"');
    expect(email.html).not.toContain("github.com/example/demo?utm");
    expect(email.html).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(email.html).toContain("No. 30 · Dec 9");
    expect(email.text).toContain(`Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}`);
  });

  it("lists each entry once even when sections repeat it", () => {
    const email = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
    });
    expect((email.text.match(/^.*New 0 \[MCP server\]$/gm) ?? []).length).toBe(
      1,
    );
    expect((email.text.match(/New 1 \[MCP server\]/g) ?? []).length).toBe(1);
    expect(email.text).toContain("01. Backed [Skill]");
  });

  it("renders three fresh cards then compact rows", () => {
    const email = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
    });
    expect((email.html.match(/padding:16px 18px/g) ?? []).length).toBe(
      FRESH_CARDS,
    );
    expect(email.html).toContain(">04<");
  });

  it("puts the approve button only in the review preview and skips tracking there", () => {
    const review = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
      approveUrl: "https://heyclau.de/brief/approve?token=a&b",
      number: 30,
    });
    expect(review.subject.startsWith("[Review] ")).toBe(true);
    expect(review.html).toContain("Approve &amp; schedule send");
    expect(review.html).toContain("token=a&amp;b");
    expect(review.html).not.toContain("utm_source");
    expect(review.html).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(review.text).toContain(
      "Approve & schedule: https://heyclau.de/brief/approve?token=a&b",
    );
  });

  it("prefers the editor note for the preheader", () => {
    const email = buildBriefEmail({
      brief: { ...payload, note: "Hello <readers>" },
      siteUrl,
      dateLabel: "2026-12-09",
    });
    expect(email.html).toContain("From the editor");
    expect(email.html).toContain("Hello &lt;readers&gt;");
    expect(email.html).toMatch(/display:none[^>]*>Hello &lt;readers&gt;&#847;/);
  });

  it("summarises the issue in the preheader without an editor note", () => {
    const story = buildBriefStory(payload);
    const preheader = briefPreheader(story);
    expect(preheader.startsWith("Pick of the week: New 0 · ")).toBe(true);
    expect(preheader).toContain("more new");
    expect(preheader.length).toBeLessThanOrEqual(110);
    expect(briefPreheader(story, "  A note  ")).toBe("A note");
    const email = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
    });
    expect(email.html).toMatch(/display:none[^>]*>Pick of the week: New 0 · /);
    expect(email.html).toContain("&#847;&zwnj;&nbsp;");
  });

  it("links the archive copy and invites forwarded readers to subscribe", () => {
    const numbered = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
      number: 30,
    });
    expect(numbered.html).toMatch(
      /href="https:\/\/heyclau\.de\/brief\/30\?[^"]*"[^>]*>Read online</,
    );
    expect(numbered.text).toContain(
      "Read this issue online: https://heyclau.de/brief/30?",
    );
    expect(numbered.html).toContain("Forwarded this?");
    expect(numbered.text).toMatch(
      /Forwarded this\? Get the Weekly Brief free: https:\/\/heyclau\.de\/brief\?/,
    );
    const unnumbered = buildBriefEmail({
      brief: payload,
      siteUrl,
      dateLabel: "2026-12-09",
    });
    expect(unnumbered.html).not.toContain(">Read online<");
    expect(unnumbered.text).not.toContain("Read this issue online");
  });

  const sponsor = {
    target: "mcp:example",
    campaign: "example-launch",
    name: "Example <Tool>",
    description: "A developer tool for MCP servers.",
    href: "https://example.com/product?utm_source=heyclaude&utm_medium=sponsorship&utm_campaign=example-launch",
  };

  it("labels one sponsor block after the pick of the week in HTML and text", () => {
    for (const approveUrl of [
      undefined,
      "https://heyclau.de/brief/approve?token=t",
    ]) {
      const email = buildBriefEmail({
        brief: { ...payload, sponsor },
        siteUrl,
        dateLabel: "2026-12-09",
        approveUrl,
        number: 30,
      });
      const lead = email.html.indexOf("Pick of the week");
      const block = email.html.indexOf(">Sponsored<");
      expect(lead).toBeGreaterThan(-1);
      expect(block).toBeGreaterThan(lead);
      expect(block).toBeLessThan(email.html.indexOf("Also new this week"));
      expect(email.html.match(/>Sponsored</g)).toHaveLength(1);
      expect(email.html).toContain(
        'href="https://example.com/product?utm_source=heyclaude&amp;utm_medium=sponsorship&amp;utm_campaign=example-launch" rel="sponsored"',
      );
      expect(email.html).toContain("Example &lt;Tool&gt;");
      expect(email.html).toContain(
        "The block marked Sponsored is a paid placement.",
      );

      const text = email.text;
      expect(text.indexOf("SPONSORED")).toBeGreaterThan(
        text.indexOf("PICK OF THE WEEK"),
      );
      expect(text.indexOf("SPONSORED")).toBeLessThan(
        text.indexOf("ALSO NEW THIS WEEK"),
      );
      expect(text).toContain(
        `SPONSORED\nExample <Tool>\n    A developer tool for MCP servers.\n    ${sponsor.href}`,
      );
    }
  });

  it("renders no sponsor block or disclosure without a valid booking", () => {
    for (const value of [
      undefined,
      null,
      { ...sponsor, href: "http://example.com/" },
    ]) {
      const email = buildBriefEmail({
        brief: { ...payload, sponsor: value },
        siteUrl,
        dateLabel: "2026-12-09",
      });
      expect(email.html).not.toContain("Sponsored");
      expect(email.html).not.toContain('rel="sponsored"');
      expect(email.text).not.toContain("SPONSORED");
    }
  });

  it("degrades to a quiet-week email", () => {
    const email = buildBriefEmail({
      brief: {},
      siteUrl,
      dateLabel: "not-a-date",
    });
    expect(email.subject).toBe("HeyClaude Weekly Brief: a quiet week");
    expect(email.html).toContain("No notable activity this week.");
    expect(email.html).not.toContain("Read this issue online");
    expect(email.text).toContain("No notable activity this week.");
    expect(email.html).toContain("utm_campaign=weekly-brief");
  });
});
