import { describe, expect, it } from "vitest";

import {
  CARD_LIST_FIELDS,
  CARD_NOTE,
  toEntryCard,
  withEntryCards,
} from "../packages/mcp/src/registry-card-lib.js";
import { TOOL_OPERATIONS } from "../packages/mcp/src/registry.js";

const full = {
  key: "mcp:example",
  category: "mcp",
  slug: "example",
  title: "Example",
  description: "An example server.",
  tags: ["a", "b", "c", "d", "e", "f", "g"],
  platforms: ["claude-code"],
  brandName: "Example Inc",
  submittedBy: "someone",
  claimStatus: "verified",
  safetyNotes: ["Runs commands."],
  privacyNotes: [],
  url: "https://heyclau.de/entry/mcp/example",
  canonicalUrl: "https://heyclau.de/entry/mcp/example",
  searchScore: 42,
  searchReasons: ["r1", "r2", "r3", "r4", "r5", "r6"],
  installable: true,
  trust: {
    source: {
      status: "available",
      githubStars: 1200,
      repoUpdatedAt: "2026-12-01T00:00:00Z",
    },
    package: { downloadTrust: "first-party", packageVerified: true },
    disclosures: {
      safetyNotes: ["Runs commands."],
      hasSafetyNotes: true,
      hasPrivacyNotes: false,
    },
  },
};

describe("toEntryCard", () => {
  it("keeps identity, fit and trust flags and drops the heavy fields", () => {
    expect(toEntryCard(full)).toEqual({
      key: "mcp:example",
      category: "mcp",
      slug: "example",
      title: "Example",
      description: "An example server.",
      canonicalUrl: "https://heyclau.de/entry/mcp/example",
      tags: ["a", "b", "c", "d", "e", "f"],
      platforms: ["claude-code"],
      stars: 1200,
      repoUpdatedAt: "2026-12-01T00:00:00Z",
      sourceBacked: true,
      hasSafetyNotes: true,
      hasPrivacyNotes: false,
      packageTrust: "first-party",
      packageVerified: true,
      claimed: true,
      installable: true,
      score: 42,
      reasons: ["r1", "r2", "r3", "r4", "r5"],
    });
  });

  it("is much smaller than the full result", () => {
    const withNotes = {
      ...full,
      safetyNotes: Array(5).fill("x".repeat(300)),
      trust: {
        ...full.trust,
        disclosures: {
          ...full.trust.disclosures,
          safetyNotes: Array(5).fill("x".repeat(300)),
        },
      },
    };
    expect(JSON.stringify(toEntryCard(withNotes)).length).toBeLessThan(
      JSON.stringify(withNotes).length / 4,
    );
  });

  it("leaves out fields with nothing to say", () => {
    const card = toEntryCard({
      category: "guides",
      slug: "g",
      title: "G",
      description: "",
      url: "https://heyclau.de/entry/guides/g",
      tags: [],
      platforms: [],
      searchScore: 0,
      trust: { package: { downloadTrust: "none" } },
    });
    expect(card).toEqual({
      key: "guides:g",
      category: "guides",
      slug: "g",
      title: "G",
      description: "",
      canonicalUrl: "https://heyclau.de/entry/guides/g",
      sourceBacked: false,
      hasSafetyNotes: false,
      hasPrivacyNotes: false,
    });
    expect(toEntryCard(undefined)).toMatchObject({ key: ":", title: "" });
  });

  it("marks an archived source, and says nothing about any other", () => {
    const card = (source: object) => toEntryCard({ trust: { source } });
    expect(card({ repoArchived: true }).repoArchived).toBe(true);
    expect(card({})).not.toHaveProperty("repoArchived");
  });

  it("reads note flags from the notes when there is no trust summary", () => {
    expect(toEntryCard({ safetyNotes: ["a"], privacyNotes: [] })).toMatchObject(
      { hasSafetyNotes: true, hasPrivacyNotes: false },
    );
  });

  it("takes installable from the client-specific install block first", () => {
    // toEntrySummary sets the entry's own flag; toolboxInstall says whether
    // the requested client has a setup.
    expect(
      toEntryCard({ installable: true, install: { installable: false } })
        .installable,
    ).toBe(false);
    expect(toEntryCard({ installable: true }).installable).toBe(true);
    expect(toEntryCard({})).not.toHaveProperty("installable");
  });

  it("keeps a guided task's workflow", () => {
    const workflow = {
      comparisonUrl: "https://heyclau.de/compare/x",
      tryFirst: "Use the built-in option.",
      fit: "why",
      check: "Run it once.",
    };
    expect(toEntryCard({ workflow }).workflow).toEqual(workflow);
    expect(toEntryCard({ workflow: "no" })).not.toHaveProperty("workflow");
  });

  it("carries a recommendation's fit, a relation and an update", () => {
    expect(
      toEntryCard({
        why: ["fits"],
        searchReasons: ["ignored"],
        caveats: ["check it"],
        install: { installable: false },
        score: 7,
      }),
    ).toMatchObject({
      reasons: ["fits"],
      caveats: ["check it"],
      installable: false,
      score: 7,
    });
    expect(
      toEntryCard({
        relation: "alternative",
        relatedScore: 9,
        relatedReasons: ["tag:x"],
        searchScore: 3,
      }),
    ).toMatchObject({ relation: "alternative", score: 9, reasons: ["tag:x"] });
    expect(
      toEntryCard({
        toolboxReasons: ["t"],
        updatedAt: "2026-12-02",
        updateKind: "added",
        dateAdded: "2026-12-01",
      }),
    ).toMatchObject({
      reasons: ["t"],
      updatedAt: "2026-12-02",
      updateKind: "added",
      dateAdded: "2026-12-01",
    });
  });
});

describe("withEntryCards", () => {
  it("covers only operations a tool can run", () => {
    const operations = Object.values(TOOL_OPERATIONS).flat();
    for (const name of Object.keys(CARD_LIST_FIELDS)) {
      expect(operations).toContain(name);
    }
  });

  it("turns a list tool's entries into cards and keeps the other fields", () => {
    const result = withEntryCards("registry.search", {
      ok: true,
      count: 1,
      query: "x",
      entries: [full],
    });
    expect(result).toMatchObject({ ok: true, count: 1, query: "x" });
    expect(result.cardNote).toBe(CARD_NOTE);
    expect(result.entries).toEqual([toEntryCard(full)]);

    const recommended = withEntryCards("registry.recommend", {
      ok: true,
      recommendations: [full],
      installPlan: [{ key: "mcp:example", step: "command" }],
    });
    expect(recommended.recommendations[0]).not.toHaveProperty("trust");
    expect(recommended.installPlan).toEqual([
      { key: "mcp:example", step: "command" },
    ]);
  });

  it("returns other tools' answers, errors and odd shapes unchanged", () => {
    const detail = { ok: true, entries: [full] };
    expect(withEntryCards("entry.detail", detail)).toBe(detail);
    const error = { ok: false, error: { code: "invalid_request" } };
    expect(withEntryCards("registry.search", error)).toBe(error);
    const noList = { ok: true, entries: "none" };
    expect(withEntryCards("registry.search", noList)).toBe(noList);
    expect(withEntryCards("registry.search", null)).toBe(null);
  });
});
