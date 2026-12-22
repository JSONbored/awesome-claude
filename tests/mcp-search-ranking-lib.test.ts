import { describe, expect, it } from "vitest";

import {
  ENTRY_SOURCE_URL_FIELDS,
  entryClaimStatusValue,
  entryHasPrivacyNotes,
  entryHasSafetyNotes,
  entryIsInstallable,
  entryPackageTrustValue,
  entrySourceStatusValue,
  entrySourceUrls,
  matchesRegistryPlatform,
  matchesRegistryQuery,
  normalizeRegistryPlatform,
  normalizedRegistrySearchText,
  normalizeRegistrySearchQuery,
  rankRegistrySearchEntries,
  scoreRegistrySearchEntry,
  tokenizeRegistrySearchQuery,
} from "../packages/mcp/src/search-ranking-lib.js";
import {
  matchesRegistryQuery as matchesRegistryQueryFromWrapper,
  scoreRegistrySearchEntry as scoreRegistrySearchEntryFromWrapper,
} from "../packages/mcp/src/search-ranking.js";

function makeEntry(overrides: Record<string, unknown> = {}) {
  return {
    category: "mcp",
    slug: "browser-bridge",
    title: "Browser Bridge",
    description: "Runs Playwright automation for Claude Code sessions.",
    tags: ["browser-automation"],
    keywords: ["playwright", "browser automation"],
    platforms: ["claude-code"],
    installCommand: "npx -y browser-bridge",
    ...overrides,
  };
}

describe("search-ranking-lib query normalization", () => {
  it("normalizes and tokenizes registry search queries", () => {
    expect(normalizeRegistrySearchQuery("  Browser PLAYWRIGHT  ")).toBe(
      "browser playwright",
    );
    expect(
      tokenizeRegistrySearchQuery("browser playwright automation"),
    ).toEqual(["browser", "playwright", "automation"]);
    expect(tokenizeRegistrySearchQuery("a")).toEqual([]);
  });

  it("caps query length and token count", () => {
    const longQuery = "browser ".repeat(80);
    expect(normalizeRegistrySearchQuery(longQuery).length).toBeLessThanOrEqual(
      256,
    );
    expect(tokenizeRegistrySearchQuery(longQuery).length).toBeLessThanOrEqual(
      12,
    );
  });
});

describe("search-ranking-lib platform and haystack helpers", () => {
  it("normalizes platform aliases", () => {
    expect(normalizeRegistryPlatform("claude")).toBe("claude-code");
    expect(normalizeRegistryPlatform("cursor-rules")).toBe("cursor");
    expect(normalizeRegistryPlatform("antigravity")).toBe("antigravity");
    expect(normalizeRegistryPlatform("unknown-platform")).toBe("");
    expect(normalizeRegistryPlatform("Cluade Code")).toBe("");
  });

  it("builds normalized search text from entry metadata", () => {
    const haystack = normalizedRegistrySearchText(
      makeEntry({
        safetyNotes: ["Runs local browser automation."],
        privacyNotes: ["Reads selected project files."],
      }),
    );
    expect(haystack).toContain("browser bridge");
    expect(haystack).toContain("runs local browser automation");
  });

  it("matches registry platforms and blank platform filters", () => {
    const entry = makeEntry({ platforms: ["claude-code", "cursor"] });
    expect(matchesRegistryPlatform(entry, "claude")).toBe(true);
    expect(matchesRegistryPlatform(entry, "codex")).toBe(false);
    expect(matchesRegistryPlatform(entry, "")).toBe(true);
    // Unrecognized / misspelled platforms are treated as "no filter".
    expect(matchesRegistryPlatform(entry, "Cluade Code")).toBe(true);
  });
});

describe("search-ranking-lib trust and install signals", () => {
  it("detects installable entries and source availability", () => {
    expect(entryIsInstallable(makeEntry())).toBe(true);
    expect(
      entryIsInstallable(
        makeEntry({
          installCommand: "",
          configSnippet: "",
          downloadUrl: "",
          installable: false,
        }),
      ),
    ).toBe(false);
    expect(
      entrySourceStatusValue(makeEntry({ repoUrl: "https://x.test" })),
    ).toBe("available");
    expect(entrySourceStatusValue(makeEntry({ repoUrl: "" }))).toBe("missing");
  });

  it("treats url-only entries as source-available via the shared field list", () => {
    // Historical bug: hosts counted `url`, status did not — they disagreed.
    expect(
      entrySourceStatusValue(
        makeEntry({
          documentationUrl: "",
          docsUrl: "",
          repoUrl: "",
          githubUrl: "",
          sourceUrl: "",
          url: "https://heyclau.de/entry/mcp/browser-bridge",
        }),
      ),
    ).toBe("available");
    expect(
      entrySourceUrls(
        makeEntry({
          documentationUrl: "",
          docsUrl: "",
          repoUrl: "",
          githubUrl: "",
          sourceUrl: "",
          url: "https://heyclau.de/entry/mcp/browser-bridge",
        }),
      ),
    ).toEqual(["https://heyclau.de/entry/mcp/browser-bridge"]);
  });

  it("exports the canonical shared ENTRY_SOURCE_URL_FIELDS union", () => {
    expect(ENTRY_SOURCE_URL_FIELDS).toEqual([
      "documentationUrl",
      "docsUrl",
      "repoUrl",
      "githubUrl",
      "sourceUrl",
      "url",
      "canonicalUrl",
      "llmsUrl",
      "apiUrl",
    ]);
  });

  it("reads package trust, claim status, and safety/privacy notes", () => {
    expect(
      entryPackageTrustValue(
        makeEntry({ downloadTrust: "first-party", downloadUrl: "/x.zip" }),
      ),
    ).toBe("first-party");
    expect(entryClaimStatusValue(makeEntry({ claimStatus: "verified" }))).toBe(
      "verified",
    );
    expect(
      entryHasSafetyNotes(
        makeEntry({ trustSignals: { hasSafetyNotes: true }, safetyNotes: [] }),
      ),
    ).toBe(true);
    expect(
      entryHasPrivacyNotes(makeEntry({ privacyNotes: ["Reads local files."] })),
    ).toBe(true);
  });
});

describe("search-ranking-lib query matching and ranking", () => {
  it("matches multi-token registry queries regardless of order", () => {
    const entry = makeEntry();
    expect(matchesRegistryQuery(entry, "browser playwright")).toBe(true);
    expect(matchesRegistryQuery(entry, "playwright browser")).toBe(true);
    expect(matchesRegistryQuery(entry, "spreadsheet export")).toBe(false);
  });

  it("expands shorthand aliases such as gh and automation", () => {
    const entry = makeEntry({
      title: "Repository Review MCP",
      tags: ["github", "code-review"],
      keywords: ["repository review"],
    });
    expect(matchesRegistryQuery(entry, "gh review")).toBe(true);
    expect(
      matchesRegistryQuery(
        makeEntry({
          title: "QA Automation MCP",
          tags: ["testing", "qa"],
          keywords: ["automated browser checks"],
        }),
        "automation qa",
      ),
    ).toBe(true);
  });

  it("does not inherit prototype property names as alias keys", () => {
    const entry = makeEntry({
      title: "Constructor Fixture",
      keywords: ["constructor"],
    });
    expect(matchesRegistryQuery(entry, "constructor")).toBe(true);
    expect(matchesRegistryQuery(entry, "constructor spreadsheet")).toBe(false);
  });

  it("scores ranked registry search using alias expansion", () => {
    const entry = makeEntry();
    const ranked = scoreRegistrySearchEntry(entry, "browser playwright");
    expect(ranked.score).toBeGreaterThan(0);
    expect(ranked.reasons.length).toBeGreaterThan(0);
    expect(scoreRegistrySearchEntry(entry, ",".repeat(10_000))).toEqual({
      score: 0,
      reasons: [],
    });
  });

  it("ranks entries by score and dateAdded tie-breakers", () => {
    const older = makeEntry({
      slug: "older",
      title: "Browser Bridge Older",
      dateAdded: "2026-01-01",
    });
    const newer = makeEntry({
      slug: "newer",
      title: "Browser Bridge Newer",
      dateAdded: "2026-02-01",
    });
    const ranked = rankRegistrySearchEntries([older, newer], "browser bridge");
    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.entry?.slug).toBe("newer");
    expect(ranked[1]?.entry?.slug).toBe("older");
  });
});

describe("search-ranking re-export compatibility", () => {
  it("keeps the public wrapper wired to the extracted lib", () => {
    const entry = makeEntry();
    expect(matchesRegistryQueryFromWrapper(entry, "browser playwright")).toBe(
      matchesRegistryQuery(entry, "browser playwright"),
    );
    expect(
      scoreRegistrySearchEntryFromWrapper(entry, "browser playwright").score,
    ).toBe(scoreRegistrySearchEntry(entry, "browser playwright").score);
  });
});

describe("search-ranking-lib scoring branch coverage", () => {
  it("rewards slug/category/tag/keyword/platform token matches", () => {
    const { reasons } = scoreRegistrySearchEntry(
      {
        title: "Alpha",
        slug: "mcp-x",
        category: "mcp",
        tags: ["mcp"],
        keywords: ["mcp"],
        platforms: ["mcp"],
      },
      "mcp",
    );
    expect(reasons).toEqual(
      expect.arrayContaining([
        "slug phrase",
        "category match",
        "tag match",
        "keyword match",
        "category term",
        "platform match",
      ]),
    );
  });

  it("adds trust reasons from source, package, notes, and claim signals", () => {
    const { reasons } = scoreRegistrySearchEntry(
      {
        title: "alpha",
        slug: "s",
        category: "c",
        installCommand: "x",
        sourceUrl: "https://example.com/repo",
        downloadTrust: "first-party",
        safetyNotes: [{ text: "runs shell" }],
        privacyNotes: [{ text: "reads files" }],
        claimStatus: "verified",
      },
      "alpha",
    );
    expect(reasons).toEqual(
      expect.arrayContaining([
        "installable",
        "source-backed",
        "trusted package",
        "safety notes",
        "privacy notes",
        "reviewed",
      ]),
    );
  });

  it("honors trustSignals.packageVerified and reviewedBy as alternates", () => {
    const { reasons } = scoreRegistrySearchEntry(
      {
        title: "gamma",
        trustSignals: { packageVerified: true },
        reviewedBy: "maint",
      },
      "gamma",
    );
    expect(reasons).toEqual(
      expect.arrayContaining(["trusted package", "reviewed"]),
    );
  });

  it("returns an empty result when the query has no usable tokens", () => {
    expect(scoreRegistrySearchEntry({ title: "anything" }, ".")).toEqual({
      score: 0,
      reasons: [],
    });
  });
});

describe("search-ranking-lib intent profiles", () => {
  it("scores category/tag/keyword/title and trust intent for a matched profile", () => {
    const { reasons } = scoreRegistrySearchEntry(
      {
        title: "Code Review Helper",
        category: "agents",
        tags: ["code-review"],
        keywords: ["code review"],
        sourceUrl: "https://example.com/repo",
        safetyNotes: [{ text: "n" }],
        privacyNotes: [{ text: "n" }],
        downloadTrust: "first-party",
      },
      "code review",
    );
    expect(reasons).toEqual(
      expect.arrayContaining([
        "query intent",
        "intent title",
        "intent tag",
        "intent keyword",
        "intent category",
        "trust intent",
      ]),
    );
  });

  it("matches intent platforms for a platform-scoped profile", () => {
    const { reasons } = scoreRegistrySearchEntry(
      {
        title: "Browser Automation Tool",
        category: "mcp",
        platforms: ["claude-code"],
        trustSignals: { packageVerified: true },
      },
      "browser automation",
    );
    expect(reasons).toEqual(
      expect.arrayContaining(["platform match", "trust intent"]),
    );
  });

  it("skips trust weighting for a non-trust-weighted profile", () => {
    const { reasons } = scoreRegistrySearchEntry(
      { title: "plain", category: "skills" },
      "design skill",
    );
    expect(reasons).toContain("intent category");
    expect(reasons).not.toContain("trust intent");
  });

  it("omits query intent when a matched profile scores nothing", () => {
    expect(
      scoreRegistrySearchEntry({ title: "nope", category: "other" }, "safe mcp")
        .reasons,
    ).not.toContain("query intent");
  });
});

describe("search-ranking-lib ranking and helper fallbacks", () => {
  it("breaks score ties by newest date then original index", () => {
    const byDate = rankRegistrySearchEntries(
      [
        { title: "a", dateAdded: "2026-01-01" },
        { title: "a", dateAdded: "2026-05-01" },
      ],
      "zzz",
    );
    expect(byDate.map((row) => row.entry.dateAdded)).toEqual([
      "2026-05-01",
      "2026-01-01",
    ]);
    const byIndex = rankRegistrySearchEntries(
      [{ title: "a" }, { title: "a" }],
      "zzz",
    );
    expect(byIndex.map((row) => row.index)).toEqual([0, 1]);
  });

  it("defaults missing array fields when building search text", () => {
    expect(normalizedRegistrySearchText({})).toBe("");
  });

  it("treats blank queries as matches and unusable tokens as misses", () => {
    expect(matchesRegistryQuery({}, "")).toBe(true);
    expect(matchesRegistryQuery({}, ".")).toBe(false);
  });

  it("passes platform filters through when no platform is requested", () => {
    expect(matchesRegistryPlatform({}, "")).toBe(true);
  });

  it("returns empty string for an unknown platform alias instead of leaking raw input", () => {
    expect(normalizeRegistryPlatform("MyTool")).toBe("");
  });
});

describe("prepared entry search text", () => {
  it("ranks and matches the same entry identically on every query it is reused for", () => {
    const entry = makeEntry();
    const first = scoreRegistrySearchEntry(entry, "browser");
    expect(scoreRegistrySearchEntry(entry, "browser")).toEqual(first);
    expect(matchesRegistryQuery(entry, "browser")).toBe(true);
    expect(matchesRegistryQuery(entry, "no-such-term-xyz")).toBe(false);
    // A different object with other text is prepared on its own, not served another entry's text.
    const other = makeEntry({
      slug: "db-helper",
      title: "Database Helper",
      description: "Queries Postgres.",
      tags: ["database"],
      keywords: ["postgres"],
      installCommand: "npx -y db-helper",
    });
    expect(matchesRegistryQuery(other, "browser bridge")).toBe(false);
    expect(matchesRegistryQuery(other, "database")).toBe(true);
  });
});

describe("search fast paths keep the same answers", () => {
  it("matches a short candidate only at a word start and a longer one anywhere in the text", () => {
    const entry = makeEntry({
      title: "ESLint Helper",
      description: "",
      tags: [],
      keywords: [],
    });
    expect(matchesRegistryQuery(entry, "lint")).toBe(true);
    expect(matchesRegistryQuery(entry, "he")).toBe(true);
    expect(matchesRegistryQuery(entry, "nt")).toBe(false);
    // Asked again of the same entry object, the kept answers are the same.
    expect(matchesRegistryQuery(entry, "lint")).toBe(true);
    expect(matchesRegistryQuery(entry, "nt")).toBe(false);
  });

  it("orders a ranked item's reasons when read, equal to the entry's own score", () => {
    const entries = [
      makeEntry({ slug: "one", title: "Browser Bridge" }),
      makeEntry({ slug: "two", title: "Bridge Tools" }),
    ];
    const ranked = rankRegistrySearchEntries(entries, "browser bridge");
    for (const item of ranked) {
      const expected = scoreRegistrySearchEntry(item.entry, "browser bridge");
      expect(item.score).toBe(expected.score);
      expect(item.reasons).toEqual(expected.reasons);
      expect(JSON.parse(JSON.stringify(item)).reasons).toEqual(
        expected.reasons,
      );
    }
  });

  it("gives a word-start match its prefix point and a mid-word match none", () => {
    const prefix = makeEntry({
      slug: "p",
      title: "Lint Runner",
      description: "",
      tags: [],
      keywords: [],
    });
    const midWord = makeEntry({
      slug: "m",
      title: "ESLint Runner",
      description: "",
      tags: [],
      keywords: [],
    });
    const prefixScore = scoreRegistrySearchEntry(prefix, "lint").score;
    const midWordScore = scoreRegistrySearchEntry(midWord, "lint").score;
    expect(prefixScore - midWordScore).toBe(2);
  });
});

describe("search-ranking-lib archived sources", () => {
  const kept = makeEntry({ slug: "kept", title: "Kept" });
  const archived = makeEntry({
    slug: "archived",
    title: "Attic",
    repoStats: { archived: true },
  });

  it("puts a maintained project first when both fit", () => {
    expect(
      rankRegistrySearchEntries([archived, kept], "playwright automation").map(
        (item) => item.entry.slug,
      ),
    ).toEqual(["kept", "archived"]);
  });

  it("still finds an archived one by its name", () => {
    expect(
      rankRegistrySearchEntries([kept, archived], "attic")[0].entry.slug,
    ).toBe("archived");
  });
});

describe("search-ranking-lib packages and addresses", () => {
  const linear = makeEntry({
    slug: "linear",
    title: "Linear",
    identifiers: ["mcp.linear.app/mcp", "mcp.linear.app"],
  });
  const playwright = makeEntry({
    slug: "playwright",
    title: "Playwright",
    identifiers: ["@playwright/mcp", "playwright-mcp"],
    repoUrl: "https://github.com/microsoft/playwright-mcp",
  });
  const loud = makeEntry({
    slug: "loud",
    description: "Serves https://loud.example/mcp for @playwright fans.",
  });
  const entries = [loud, linear, playwright];
  const found = (query: string) =>
    rankRegistrySearchEntries(
      entries.filter((entry) => matchesRegistryQuery(entry, query)),
      query,
    ).map((item) => item.entry.slug);

  it("finds a server by what someone's settings call it", () => {
    for (const query of [
      "https://mcp.linear.app/mcp",
      "https://mcp.linear.app/mcp/?team=1#x",
      "mcp.linear.app",
      // An older address of the same server.
      "https://mcp.linear.app/sse",
    ])
      expect(found(query), query).toEqual(["linear"]);
    for (const query of [
      "@playwright/mcp",
      "@playwright/mcp@latest",
      "npx -y @playwright/mcp@0.0.41 --headless",
      "npx playwright-mcp",
      "https://github.com/microsoft/playwright-mcp.git",
      "https://github.com/microsoft/playwright-mcp/tree/main/src",
      "ghcr.io/microsoft/playwright-mcp:v1",
    ])
      expect(found(query)[0], query).toBe("playwright");
  });

  it("puts what is named above what only has the words", () => {
    const words = makeEntry({
      slug: "mcp-linear-app-mcp",
      title: "https mcp.linear.app/mcp",
      tags: ["mcp", "linear", "app"],
    });
    const query = "https://mcp.linear.app/mcp";
    const [first, second] = rankRegistrySearchEntries([words, linear], query);
    expect(first.entry).toBe(linear);
    expect(first.reasons[0]).toBe("exact package or address");
    expect(second.reasons).not.toContain("exact package or address");
    // Another address of the same server counts, but less.
    const other = rankRegistrySearchEntries(
      [linear],
      "https://mcp.linear.app/sse",
    );
    expect(other[0].reasons).toContain("same repository or server");
    expect(other[0].score).toBeLessThan(first.score);
  });

  it("does not take a part of an address for a match", () => {
    expect(found("https://mcp.other.dev/mcp")).toEqual([]);
    expect(found("https://github.com/microsoft/other")).toEqual([]);
    expect(
      scoreRegistrySearchEntry(playwright, "github.com").reasons,
    ).not.toContain("exact package or address");
  });
});
