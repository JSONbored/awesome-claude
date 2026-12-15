import { describe, expect, it } from "vitest";

import { clampDescription, entrySearchMetadata } from "@/lib/seo";

describe("clampDescription", () => {
  it("returns short descriptions unchanged (whitespace collapsed)", () => {
    expect(clampDescription("A concise description.")).toBe(
      "A concise description.",
    );
    expect(clampDescription("multi   space\ntext")).toBe("multi space text");
  });

  it("clamps long descriptions to <= max and cuts on a word boundary", () => {
    const long =
      "This is a deliberately long meta description that comfortably exceeds the configured " +
      "maximum length so that the clamp has to trim it down to a search-display-safe size.";
    const out = clampDescription(long);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/); // no dangling space before the ellipsis
  });

  it("respects a custom max", () => {
    expect(
      clampDescription("one two three four five six", 10).length,
    ).toBeLessThanOrEqual(10);
  });
});

describe("entry search and sharing metadata", () => {
  const title = "Example MCP server";
  const description =
    "Compare two sets of project tasks and summarize changes in Claude.";
  const entry = { title, description };

  it("preserves complete authored copy and full titles", () => {
    expect(entrySearchMetadata(entry)).toEqual(entry);
    expect(
      entrySearchMetadata({
        ...entry,
        seoTitle: "Example server",
        seoDescription: "Search tasks.",
      }),
    ).toEqual({ title: "Example server", description: "Search tasks." });
    expect(
      entrySearchMetadata({ ...entry, seoTitle: "Example ser..." }).title,
    ).toBe(title);
  });

  it("removes complete and clipped import tails without removing ordinary prose", () => {
    for (const tail of [
      "Discover tools for AI development.",
      "Discover tools fo...",
      "Discover tools for ...",
      "HeyClaude adds source links, install steps,...",
      "Discover tools for AI development. HeyClaude adds source links, install...",
    ]) {
      expect(
        entrySearchMetadata({
          ...entry,
          seoDescription: description + " " + tail,
        }).description,
      ).toBe(description);
    }
    const custom = "Search tasks. Discover tools for your team.";
    expect(
      entrySearchMetadata({ ...entry, seoDescription: custom }).description,
    ).toBe(custom);
  });

  it("uses a complete summary when the preferred copy is cut off", () => {
    expect(
      entrySearchMetadata({
        ...entry,
        seoDescription: "Compare two sets of project tasks and summ...",
      }),
    ).toEqual(entry);
    expect(
      entrySearchMetadata({
        title,
        description: "long ".repeat(45),
        cardDescription: description,
      }),
    ).toEqual(entry);
    const sentence = description.slice(0, -1) + " in your workspace.";
    expect(
      entrySearchMetadata({
        title,
        description: sentence + " More detail.".repeat(15),
      }).description,
    ).toBe(sentence);
  });

  it("keeps access qualifications even when other copy is shorter", () => {
    const seoDescription =
      "Requires a paid subscription for access to all tools...";
    expect(
      entrySearchMetadata({
        ...entry,
        seoDescription,
        cardDescription:
          "Use the unpaid option to browse your tasks without access to the whole workspace.",
      }).description,
    ).toBe(seoDescription);
    expect(
      entrySearchMetadata({
        ...entry,
        seoDescription: "Free trial available. " + "Example ".repeat(40),
      }).description,
    ).toMatch(/^Free trial available.*…$/);
    expect(
      entrySearchMetadata({
        ...entry,
        seoDescription: "Read-only access requires a subscription...",
        cardDescription:
          "Read-only access requires a subscription for this entire workspace.",
      }).description,
    ).toContain("entire workspace.");
  });
});
