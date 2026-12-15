import { describe, expect, it } from "vitest";

import type { DirectoryEntry } from "@/lib/content.server";
import {
  buildPreflightIssues,
  buildSubmissionPrPreview,
  duplicateReasonLabels,
  findDuplicateCandidates,
  isSimilarSubmissionTitle,
  missingNoteWarnings,
  normalizePreflightError,
  normalizePreflightText,
  preflightBlocker,
  preflightWarning,
  prepareDuplicateEntries,
  resolvePreflightRouteSuggestion,
  submittedSourceUrls,
  submittedSourceValues,
} from "../apps/web/src/lib/submission-preflight-lib";

function directoryEntry(
  overrides: Partial<DirectoryEntry> &
    Pick<DirectoryEntry, "category" | "slug" | "title">,
): DirectoryEntry {
  return {
    description: "Fixture directory entry.",
    author: "Fixture",
    dateAdded: "2026-01-01",
    tags: [],
    ...overrides,
  } as DirectoryEntry;
}

describe("submission preflight duplicate detection", () => {
  it("labels duplicate reasons without inheriting prototype property names", () => {
    expect(duplicateReasonLabels(["slug", "source_url"])).toEqual([
      "same slug",
      "same source",
    ]);
    expect(duplicateReasonLabels(["constructor"])).toEqual(["constructor"]);
  });

  it("reuses profiles only for the same catalog and never caches draft fields", () => {
    const entries = [
      directoryEntry({ category: "mcp", slug: "one", title: "Example One" }),
    ];
    const prepared = prepareDuplicateEntries(entries);
    const draft = {
      category: "mcp",
      slug: "draft",
      entries,
      fields: { name: "Example One" },
    };
    expect(findDuplicateCandidates(draft)).toHaveLength(1);
    expect(
      findDuplicateCandidates({ ...draft, fields: { name: "Unrelated tool" } }),
    ).toEqual([]);
    expect(prepareDuplicateEntries(entries)).toBe(prepared);
    expect(prepareDuplicateEntries([...entries])).not.toBe(prepared);
  });

  it("reserves space for exact matches after a common host fills the preview", () => {
    const entries = Array.from({ length: 12 }, (_, i) =>
      directoryEntry({
        category: "mcp",
        slug: "demo-" + i,
        title: "Demo " + i,
        docsUrl: "https://docs.example.com/" + i,
      }),
    );
    const result = findDuplicateCandidates({
      entries,
      fields: { docs_url: "https://docs.example.com/11" },
      category: "mcp",
      slug: "demo-10",
    });
    expect(result).toHaveLength(5);
    expect(result[0].reasons).toContain("slug");
    expect(result[1].reasons).toContain("source_url");
    expect(result[2].key).toBe("mcp:demo-0");
    const crowded = entries.map((e) => ({
      ...e,
      docsUrl: "https://docs.example.com/11",
    }));
    expect(
      findDuplicateCandidates({
        entries: crowded,
        fields: { docs_url: "https://docs.example.com/11" },
        category: "skills",
        slug: "other",
      }),
    ).toHaveLength(5);
  });

  it("detects slug, title, source-url, repo, and host duplicates", () => {
    const entries = [
      directoryEntry({
        category: "mcp",
        slug: "demo-server",
        title: "Demo MCP Server",
        githubUrl: "https://github.com/example/demo-server",
      }),
      directoryEntry({
        category: "mcp",
        slug: "related-server",
        title: "Related Memory Server",
        githubUrl: "https://github.com/example/related-server",
        websiteUrl: "https://docs.vendor.example.com/install",
      }),
    ];

    const slugDuplicate = findDuplicateCandidates({
      entries,
      category: "mcp",
      slug: "demo-server",
      fields: {
        name: "Different Name",
        github_url: "https://github.com/other/new-server",
      },
    });
    expect(slugDuplicate).toEqual([
      expect.objectContaining({
        key: "mcp:demo-server",
        reasons: ["slug"],
      }),
    ]);

    const sourceDuplicate = findDuplicateCandidates({
      entries,
      category: "mcp",
      slug: "new-server",
      fields: {
        name: "Brand New Server",
        github_url: "https://github.com/example/demo-server",
      },
    });
    expect(sourceDuplicate).toEqual([
      expect.objectContaining({
        key: "mcp:demo-server",
        reasons: expect.arrayContaining(["source_url", "same_repo"]),
      }),
    ]);

    const hostDuplicate = findDuplicateCandidates({
      entries,
      category: "skills",
      slug: "vendor-skill",
      fields: {
        name: "Vendor Skill Pack",
        docs_url: "https://docs.vendor.example.com/guide",
      },
    });
    expect(hostDuplicate).toEqual([
      expect.objectContaining({
        key: "mcp:related-server",
        reasons: ["same_host"],
      }),
    ]);
  });

  it("flags similar titles without treating exact matches as similar-title warnings", () => {
    expect(
      isSimilarSubmissionTitle(
        "Browser Automation MCP",
        "Browser Automation Server",
      ),
    ).toBe(true);
    expect(
      isSimilarSubmissionTitle(
        "Browser Automation MCP",
        "Browser Automation MCP",
      ),
    ).toBe(false);

    const entries = [
      directoryEntry({
        category: "mcp",
        slug: "browser-automation",
        title: "Browser Automation MCP",
      }),
    ];
    const exactTitle = findDuplicateCandidates({
      entries,
      category: "mcp",
      slug: "browser-copy",
      fields: { name: "Browser Automation MCP" },
    });
    expect(exactTitle[0]?.reasons).toEqual(["title"]);

    const similarTitle = findDuplicateCandidates({
      entries,
      category: "mcp",
      slug: "browser-copy",
      fields: { name: "Browser Automation Server" },
    });
    expect(similarTitle[0]?.reasons).toEqual(["similar_title"]);
  });

  it("canonicalizes submitted source URLs for duplicate comparison", () => {
    expect(
      submittedSourceUrls({
        github_url:
          "https://www.GitHub.com/example/demo/?utm_source=newsletter",
      }),
    ).toEqual(["https://github.com/example/demo"]);
    expect(
      submittedSourceUrls({
        github_url: "https://token@github.com/example/demo",
      }),
    ).toEqual(["https://github.com/example/demo"]);
    expect(
      submittedSourceValues({ website_url: "https://example.com" }),
    ).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      "https://example.com",
    ]);
  });

  it("ignores source values that canonicalize but fail URL parsing", () => {
    expect(
      findDuplicateCandidates({
        entries: [
          directoryEntry({
            category: "mcp",
            slug: "existing",
            title: "Existing",
          }),
        ],
        category: "mcp",
        slug: "new-entry",
        fields: {
          name: "New Entry",
          docs_url: "not a url",
        },
      }),
    ).toEqual([]);
  });

  it("matches duplicates using title when name is absent", () => {
    const entries = [
      directoryEntry({
        category: "mcp",
        slug: "title-only",
        title: "Title Only MCP",
      }),
    ];
    expect(
      findDuplicateCandidates({
        entries,
        category: "mcp",
        slug: "other",
        fields: { title: "Title Only MCP" },
      }),
    ).toEqual([
      expect.objectContaining({
        key: "mcp:title-only",
        reasons: ["title"],
      }),
    ]);
  });
});

describe("submission preflight routing helpers", () => {
  it("builds validation and privacy warnings", () => {
    const skipped = buildPreflightIssues({
      validationSkipped: true,
      validationErrors: ["Missing required field: slug"],
      duplicates: [],
    });
    expect(skipped.blockers.map((item) => item.code)).toEqual([
      "unsupported_category",
      "schema_invalid",
    ]);

    const privacy = buildPreflightIssues({
      validationSkipped: false,
      validationErrors: [],
      duplicates: [
        {
          key: "mcp:demo-server",
          category: "mcp",
          slug: "demo-server",
          title: "Demo MCP Server",
          url: "https://heyclau.de/entry/mcp/demo-server",
          reasons: ["title"],
          reasonLabels: ["same title"],
        },
      ],
      missingPrivacySummary: "Add privacy notes.",
    });
    expect(privacy.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "possible_duplicate_title",
        }),
        expect.objectContaining({
          code: "missing_privacy_notes",
          message: "Add privacy notes.",
        }),
      ]),
    );
  });

  it("builds blockers and warnings from duplicate and source-review signals", () => {
    const { blockers, warnings } = buildPreflightIssues({
      validationSkipped: false,
      validationErrors: [],
      duplicates: [
        {
          key: "mcp:demo-server",
          category: "mcp",
          slug: "demo-server",
          title: "Demo MCP Server",
          url: "https://heyclau.de/entry/mcp/demo-server",
          reasons: ["slug", "similar_title"],
          reasonLabels: ["same slug", "similar title"],
        },
      ],
      sourceGateStatus: "review",
      sourceGateSummary: "Add a canonical GitHub URL.",
      missingSafetySummary: "Add safety notes.",
    });

    expect(blockers).toEqual([
      expect.objectContaining({
        code: "duplicate_existing",
        message: expect.stringContaining("same slug"),
      }),
    ]);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "possible_duplicate_existing" }),
        expect.objectContaining({ code: "source_needs_review" }),
        expect.objectContaining({ code: "missing_safety_notes" }),
      ]),
    );
  });

  it("routes commercial and high-risk submissions away from direct PR submit", () => {
    expect(
      resolvePreflightRouteSuggestion({
        toolListingRequired: true,
        blockers: [{ code: "schema_invalid", message: "Use the tools form." }],
      }),
    ).toBe("route_away");
    expect(
      resolvePreflightRouteSuggestion({
        blockers: [{ code: "duplicate_existing", message: "duplicate" }],
      }),
    ).toBe("fix_required");
    expect(
      resolvePreflightRouteSuggestion({
        blockers: [],
        riskTier: "high",
      }),
    ).toBe("manual_review");
    expect(
      resolvePreflightRouteSuggestion({
        blockers: [],
        policyDecision: "maintainer_review",
      }),
    ).toBe("manual_review");
    expect(
      resolvePreflightRouteSuggestion({
        blockers: [],
        riskTier: "critical",
      }),
    ).toBe("manual_review");
    expect(
      resolvePreflightRouteSuggestion({
        blockers: [],
      }),
    ).toBe("submit_pr");
  });

  it("normalizes preflight helper values and errors", () => {
    expect(normalizePreflightText("  Demo  ")).toBe("Demo");
    expect(preflightBlocker("code", "message")).toEqual({
      code: "code",
      message: "message",
    });
    expect(preflightWarning("code", "message")).toEqual({
      code: "code",
      message: "message",
    });
    expect(normalizePreflightError(new Error("directory offline"))).toEqual({
      name: "Error",
      message: "directory offline",
    });
    expect(normalizePreflightError("directory offline")).toEqual({
      message: "directory offline",
    });
  });

  it("builds PR preview metadata for valid submissions", () => {
    expect(
      buildSubmissionPrPreview(
        { title: "Add MCP Server: Demo", body: "### Name\n\nDemo" },
        "mcp",
        "demo-server",
      ),
    ).toMatchObject({
      title: "Add MCP Server: Demo",
      targetPath: "content/mcp/demo-server.mdx",
      branchHint: "heyclaude/submit-mcp-demo-server",
      baseRef: "main",
    });
    expect(
      buildSubmissionPrPreview(
        { title: "Add MCP Server: Demo", body: "### Name\n\nDemo" },
        "",
        "",
      ),
    ).toMatchObject({
      targetPath: "",
      branchHint: "",
    });
  });
});

describe("missingNoteWarnings", () => {
  const risk = (ids: string[]) =>
    ({
      classificationWarnings: ids.map((id) => ({ id })),
    }) as unknown as Parameters<typeof missingNoteWarnings>[0];

  it("surfaces both note warnings when present", () => {
    const result = missingNoteWarnings(
      risk(["missing_safety_notes", "missing_privacy_notes"]),
    );
    expect(result.safety?.id).toBe("missing_safety_notes");
    expect(result.privacy?.id).toBe("missing_privacy_notes");
  });

  it("returns undefined for a note type that was not flagged", () => {
    const result = missingNoteWarnings(risk(["missing_safety_notes"]));
    expect(result.safety?.id).toBe("missing_safety_notes");
    expect(result.privacy).toBeUndefined();
  });

  it("returns both undefined when there are no classification warnings", () => {
    expect(missingNoteWarnings(risk([]))).toEqual({
      safety: undefined,
      privacy: undefined,
    });
  });
});

describe("submission-preflight-lib coverage gaps", () => {
  it("missingNoteWarnings defaults to no warnings when classificationWarnings is absent", () => {
    const result = missingNoteWarnings(
      {} as Parameters<typeof missingNoteWarnings>[0],
    );
    expect(result).toEqual({ safety: undefined, privacy: undefined });
  });

  it("isSimilarSubmissionTitle returns false when either title tokenizes to nothing", () => {
    expect(isSimilarSubmissionTitle("", "Browser Bridge")).toBe(false);
    expect(isSimilarSubmissionTitle("Browser Bridge", "")).toBe(false);
  });

  it("isSimilarSubmissionTitle returns false when a title has only short words", () => {
    // "ai ml" is non-empty and differs from the other title, but every token is
    // <= 2 chars, so titleWords() is empty and the size guard returns false.
    expect(isSimilarSubmissionTitle("ai ml", "Browser Bridge Tool")).toBe(
      false,
    );
  });

  it("findDuplicateCandidates falls back from name to title to empty", () => {
    const entry = directoryEntry({
      category: "mcp",
      slug: "x",
      title: "Browser Bridge",
    });
    // No name field -> the comparable title comes from `title` and matches.
    const byTitle = findDuplicateCandidates({
      entries: [entry],
      fields: { title: "Browser Bridge" },
      category: "mcp",
      slug: "y",
    });
    expect(byTitle.some((c) => c.reasons.includes("title"))).toBe(true);
    // Neither name nor title -> empty comparable title, no title-based match.
    const noTitle = findDuplicateCandidates({
      entries: [entry],
      fields: {},
      category: "mcp",
      slug: "y",
    });
    expect(noTitle.every((c) => !c.reasons.includes("title"))).toBe(true);
  });

  it("findDuplicateCandidates skips the slug reason when category or slug is blank", () => {
    const entry = directoryEntry({ category: "mcp", slug: "x", title: "X" });
    const result = findDuplicateCandidates({
      entries: [entry],
      fields: { name: "X" },
      category: "",
      slug: "",
    });
    expect(result.every((c) => !c.reasons.includes("slug"))).toBe(true);
  });

  it("buildPreflightIssues uses a default source-review message when no summary is given", () => {
    const result = buildPreflightIssues({
      validationSkipped: false,
      validationErrors: [],
      duplicates: [],
      sourceGateStatus: "fail",
    });
    const warning = result.warnings.find(
      (w) => w.code === "source_needs_review",
    );
    expect(warning?.message).toContain("Add a canonical GitHub");
  });
});
