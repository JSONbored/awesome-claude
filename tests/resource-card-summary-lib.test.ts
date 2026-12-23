import { describe, expect, it } from "vitest";

import { STORY_CATEGORY_LABELS } from "@/lib/brief-story-lib";
import {
  cardInstallText,
  resourceCardCategoryLabel,
  resourceCardFlag,
  resourceCardSummaryParts,
} from "@/lib/resource-card-summary-lib";
import type { Entry } from "@/types/registry";

type FlagInput = Parameters<typeof resourceCardFlag>[0];

function listing(overrides: Partial<FlagInput> = {}): FlagInput {
  return {
    category: "mcp",
    trust: "review",
    source: "source-backed",
    safetyNotes: "Runs a local process.",
    privacyNotes: "Sends nothing off the machine.",
    ...overrides,
  };
}

describe("cardInstallText", () => {
  const text = (entry: Partial<Entry>) =>
    cardInstallText({ category: "agents", slug: "a", ...entry } as Entry);

  it("copies what sets the entry up", () => {
    expect(
      text({ installsByCommand: true, installCommand: "touch a.sh" }),
    ).toBe("npx -y @heyclaude/mcp install agents/a --write");
    expect(text({ installCommand: "npx a", configSnippet: "{}" })).toBe(
      "npx a",
    );
    expect(text({ configSnippet: "{}" })).toBe("{}");
    expect(
      text({
        category: "collections",
        items: ["mcp/a", "guides/b", "rules/c", "broken"],
      }),
    ).toBe("npx -y @heyclaude/mcp install mcp/a,rules/c --write");
  });

  it("copies no example in its place", () => {
    expect(text({ fullCopy: "Review this file.", usageSnippet: "/a" })).toBe(
      "",
    );
    expect(text({ category: "collections", items: ["guides/b"] })).toBe("");
    // An outline without the config that it once had.
    expect(text({ configSnippet: "…" })).toBe("");
  });
});

describe("resourceCardFlag", () => {
  it("raises nothing for a community listing with a source and both sets of notes", () => {
    expect(resourceCardFlag(listing())).toBeNull();
    expect(
      resourceCardFlag(
        listing({
          safetyNotes: undefined,
          privacyNotes: undefined,
          safetyNotesList: ["Writes files."],
          privacyNotesList: ["Reads the repository."],
        }),
      ),
    ).toBeNull();
  });

  it("names the missing notes on a listing that can run code", () => {
    expect(resourceCardFlag(listing({ privacyNotes: undefined }))?.id).toBe(
      "no-privacy-notes",
    );
    expect(resourceCardFlag(listing({ safetyNotes: "" }))?.id).toBe(
      "no-safety-notes",
    );
    expect(
      resourceCardFlag(
        listing({ safetyNotes: undefined, privacyNotes: undefined }),
      )?.id,
    ).toBe("no-notes");
    expect(
      resourceCardFlag(
        listing({ privacyNotes: undefined, privacyNotesList: [] }),
      )?.id,
    ).toBe("no-privacy-notes");
  });

  it("does not flag missing notes where a listing cannot run code", () => {
    for (const category of [
      "guides",
      "rules",
      "collections",
      "agents",
      "tools",
    ]) {
      expect(
        resourceCardFlag(
          listing({
            category,
            safetyNotes: undefined,
            privacyNotes: undefined,
          }),
        ),
      ).toBeNull();
    }
    for (const category of [
      "mcp",
      "hooks",
      "skills",
      "commands",
      "statuslines",
    ]) {
      expect(
        resourceCardFlag(
          listing({
            category,
            safetyNotes: undefined,
            privacyNotes: undefined,
          }),
        )?.id,
      ).toBe("no-notes");
    }
  });

  it("says when the project is archived, before what its listing lacks", () => {
    const repoStats = { archived: true };
    expect(
      resourceCardFlag(listing({ repoStats, source: "unverified" }))?.id,
    ).toBe("archived");
    expect(resourceCardFlag(listing({ repoStats, trust: "blocked" }))?.id).toBe(
      "blocked",
    );
  });

  it("puts the most serious exception first", () => {
    const bare = { safetyNotes: undefined, privacyNotes: undefined };
    expect(
      resourceCardFlag(
        listing({ ...bare, trust: "blocked", source: "unverified" }),
      ),
    ).toEqual(expect.objectContaining({ id: "blocked", tone: "danger" }));
    expect(
      resourceCardFlag(
        listing({ ...bare, trust: "limited", source: "unverified" }),
      ),
    ).toEqual(expect.objectContaining({ id: "limited", tone: "warn" }));
    expect(
      resourceCardFlag(listing({ ...bare, source: "unverified" }))?.id,
    ).toBe("unverified-source");
    expect(
      resourceCardFlag(listing({ category: "guides", source: "unverified" }))
        ?.id,
    ).toBe("unverified-source");
  });

  it("gives every flag a label and a longer explanation", () => {
    const flags = [
      resourceCardFlag(listing({ trust: "blocked" })),
      resourceCardFlag(listing({ trust: "limited" })),
      resourceCardFlag(listing({ source: "unverified" })),
      resourceCardFlag(
        listing({ safetyNotes: undefined, privacyNotes: undefined }),
      ),
      resourceCardFlag(listing({ safetyNotes: undefined })),
      resourceCardFlag(listing({ privacyNotes: undefined })),
    ];
    for (const flag of flags) {
      expect(flag?.label).toBeTruthy();
      expect(flag?.detail.length).toBeGreaterThan(flag?.label.length ?? 0);
    }
    expect(new Set(flags.map((flag) => flag?.id)).size).toBe(flags.length);
  });
});

describe("resourceCardSummaryParts", () => {
  const entry = (
    overrides: Partial<Pick<Entry, "category" | "trust" | "source">> = {},
  ) => ({
    category: "mcp",
    trust: "review" as const,
    source: "source-backed" as const,
    ...overrides,
  });

  it("names the category and the source in plain text", () => {
    expect(resourceCardSummaryParts(entry())).toEqual([
      "MCP server",
      "Source-backed",
    ]);
    expect(
      resourceCardSummaryParts(
        entry({ category: "skills", source: "first-party" }),
      ),
    ).toEqual(["Skill", "First-party"]);
    expect(
      resourceCardSummaryParts(
        entry({ category: "tools", source: "external" }),
      ),
    ).toEqual(["Tool", "External source"]);
  });

  it("leaves the category out where the page already names it", () => {
    expect(resourceCardSummaryParts(entry(), { showCategory: false })).toEqual([
      "Source-backed",
    ]);
    expect(resourceCardSummaryParts(entry(), { showCategory: true })).toEqual([
      "MCP server",
      "Source-backed",
    ]);
  });

  it("says when a maintainer reviewed the listing, and nothing for the default", () => {
    expect(resourceCardSummaryParts(entry({ trust: "trusted" }))).toEqual([
      "MCP server",
      "Maintainer-reviewed",
      "Source-backed",
    ]);
    expect(resourceCardSummaryParts(entry({ trust: "review" }))).not.toContain(
      "Community",
    );
  });

  it("leaves an unverified source to the flag", () => {
    expect(resourceCardSummaryParts(entry({ source: "unverified" }))).toEqual([
      "MCP server",
    ]);
    expect(
      resourceCardSummaryParts(entry({ source: "unverified" }), {
        showCategory: false,
      }),
    ).toEqual([]);
  });
});

describe("resourceCardCategoryLabel", () => {
  it("uses the same singular names as the Weekly Brief", () => {
    for (const [category, label] of Object.entries(STORY_CATEGORY_LABELS)) {
      if (category === "jobs") continue;
      expect(resourceCardCategoryLabel(category)).toBe(label);
    }
  });

  it("falls back to a capitalised id, and to nothing for no category", () => {
    expect(resourceCardCategoryLabel("prompts")).toBe("Prompts");
    expect(resourceCardCategoryLabel("")).toBe("");
    expect(
      resourceCardSummaryParts({
        category: "",
        trust: "review",
        source: "external",
      }),
    ).toEqual(["External source"]);
  });
});
