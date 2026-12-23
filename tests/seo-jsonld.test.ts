import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  buildEntryJsonLd,
  buildEntryJsonLdSnapshot,
  buildItemListJsonLd,
  buildJobPostingJsonLd,
  buildToolSoftwareApplicationJsonLd,
  buildWebPageJsonLd,
  buildWebsiteJsonLd,
} from "@heyclaude/registry/seo";
import { buildEntryCitationFacts } from "@heyclaude/registry/llms";

import { loadContentEntries, repoRoot } from "./helpers/registry-fixtures";
import { ENTRIES } from "../apps/web/src/data/entries";
import { COMMERCIAL_TOOLS } from "../apps/web/src/data/tools";
import { entryWebPageDateModified } from "../apps/web/src/lib/entry-webpage-jsonld-lib";

describe("SEO JSON-LD policy", () => {
  const entries = loadContentEntries();
  const firstEntry = entries.find((entry) => entry.category !== "tools");

  it("emits sitewide WebSite SearchAction metadata", () => {
    const website = buildWebsiteJsonLd({
      siteUrl: "https://heyclau.de",
      name: "HeyClaude",
      description: "Directory test.",
    });
    expect(website["@type"]).toBe("WebSite");
    expect(website.potentialAction["@type"]).toBe("SearchAction");
    expect(website.potentialAction.target.urlTemplate).toBe(
      "https://heyclau.de/browse?q={search_term_string}",
    );
  });

  it("emits valid breadcrumb and collection/list structures", () => {
    const breadcrumb = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://heyclau.de" },
      { name: "Browse", url: "https://heyclau.de/browse" },
    ]);
    expect(breadcrumb["@type"]).toBe("BreadcrumbList");
    expect(breadcrumb.itemListElement).toHaveLength(2);
    expect(breadcrumb.itemListElement[0].position).toBe(1);

    const itemList = buildItemListJsonLd(
      entries.slice(0, 3).map((entry) => ({
        name: entry.title,
        url: `https://heyclau.de/entry/${entry.category}/${entry.slug}`,
      })),
      { name: "Test list" },
    );
    expect(itemList["@type"]).toBe("ItemList");
    expect(itemList.numberOfItems).toBe(Math.min(3, entries.length));

    const collectionPage = buildCollectionPageJsonLd({
      siteUrl: "https://heyclau.de",
      path: "/mcp",
      name: "MCP",
      description: "MCP directory.",
    });
    expect(collectionPage["@type"]).toBe("CollectionPage");
  });

  it("emits entry schema snapshots without fabricated rich-result fields", () => {
    expect(firstEntry).toBeTruthy();
    const entry = firstEntry!;
    const entryJsonLd = buildEntryJsonLd(entry, {
      siteUrl: "https://heyclau.de",
    });
    expect(["CreativeWork", "SoftwareSourceCode", "TechArticle"]).toContain(
      entryJsonLd["@type"],
    );
    expect(entryJsonLd.url).toBe(
      `https://heyclau.de/entry/${entry.category}/${entry.slug}`,
    );
    expect(
      (entryJsonLd as Record<string, unknown>).aggregateRating,
    ).toBeUndefined();
    expect((entryJsonLd as Record<string, unknown>).review).toBeUndefined();
    expect(entryJsonLd.dateModified).toBeTruthy();
    expect((entryJsonLd as Record<string, unknown>).isBasedOn).toBeTruthy();

    const snapshot = buildEntryJsonLdSnapshot(entry, {
      siteUrl: "https://heyclau.de",
    });
    expect(snapshot.key).toBe(`${entry.category}:${entry.slug}`);
    expect(
      snapshot.documents.some(
        (document) => document["@type"] === "BreadcrumbList",
      ),
    ).toBe(true);
    expect(
      snapshot.documents.some((document) => document["@type"] === "WebPage"),
    ).toBe(true);
  });

  it("maps entry categories to correct JSON-LD @type via unified buildEntryJsonLd", () => {
    const CODE_LIKE_CATEGORIES = [
      "commands",
      "hooks",
      "mcp",
      "plugins",
      "statuslines",
    ];

    const guideEntry = entries.find((e) => e.category === "guides");
    if (guideEntry) {
      expect(
        buildEntryJsonLd(guideEntry, { siteUrl: "https://heyclau.de" })[
          "@type"
        ],
      ).toBe("TechArticle");
    }

    for (const category of CODE_LIKE_CATEGORIES) {
      const codeEntry = entries.find((e) => e.category === category);
      if (codeEntry) {
        expect(
          buildEntryJsonLd(codeEntry, { siteUrl: "https://heyclau.de" })[
            "@type"
          ],
        ).toBe("SoftwareSourceCode");
      }
    }

    const creativeEntry = entries.find(
      (e) =>
        e.category !== "guides" && !CODE_LIKE_CATEGORIES.includes(e.category),
    );
    if (creativeEntry) {
      expect(
        buildEntryJsonLd(creativeEntry, { siteUrl: "https://heyclau.de" })[
          "@type"
        ],
      ).toBe("CreativeWork");
    }
  });

  it("unified buildEntryJsonLd never emits fabricated trust-sensitive fields", () => {
    for (const entry of entries.slice(0, 20)) {
      const ld = buildEntryJsonLd(entry, {
        siteUrl: "https://heyclau.de",
      }) as Record<string, unknown>;
      expect(ld.aggregateRating).toBeUndefined();
      expect(ld.review).toBeUndefined();
      expect(ld.ratingValue).toBeUndefined();
      expect(ld.reviewCount).toBeUndefined();
    }
  });

  it("emits regular WebPage schema for plain pages", () => {
    const webpage = buildWebPageJsonLd({
      siteUrl: "https://heyclau.de",
      path: "/browse",
      name: "Browse",
      description: "Browse entries.",
    });
    expect(webpage["@type"]).toBe("WebPage");
    expect(webpage.url).toBe("https://heyclau.de/browse");
  });

  it("emits AI citation facts from truthful registry metadata", () => {
    const skillWithPackage = entries.find(
      (entry) => entry.category === "skills" && entry.downloadSha256,
    );
    expect(skillWithPackage).toBeTruthy();

    const facts = buildEntryCitationFacts(skillWithPackage!, {
      siteUrl: "https://heyclau.de",
    });

    expect(facts).toContain(
      `Canonical URL: https://heyclau.de/entry/${skillWithPackage!.category}/${skillWithPackage!.slug}`,
    );
    expect(facts).toContain(
      `Package SHA256: ${skillWithPackage!.downloadSha256}`,
    );
    expect(facts).toContain("Platform compatibility:");
    expect(facts).toContain("Last verified:");
    expect(facts).not.toContain("aggregateRating");
    expect(facts).not.toContain("review:");
  });

  it("includes optional citation facts only when registry metadata supports them", () => {
    const facts = buildEntryCitationFacts(
      {
        category: "skills",
        slug: "portable-agent-skill",
        title: "Portable Agent Skill",
        description: "Example skill.",
        documentationUrl: "https://example.com/docs",
        repoUrl: "https://github.com/example/portable-agent-skill",
        downloadUrl:
          "https://heyclau.de/downloads/skills/portable-agent-skill.zip",
        downloadSha256: "a".repeat(64),
        platformCompatibility: [
          { platform: "Claude", supportLevel: "native-skill" },
          { platform: "Cursor", supportLevel: "adapter" },
        ],
        author: "Example Maintainer",
        license: "MIT",
        verifiedAt: "2026-04-27",
      } as any,
      { siteUrl: "https://heyclau.de" },
    );

    expect(facts).toContain(
      "Source URLs: https://example.com/docs, https://github.com/example/portable-agent-skill",
    );
    expect(facts).toContain(`Package SHA256: ${"a".repeat(64)}`);
    expect(facts).toContain(
      "Platform compatibility: Claude (native-skill), Cursor (adapter)",
    );
    expect(facts).toContain("Author: Example Maintainer");
    expect(facts).toContain("License: MIT");
    expect(facts).toContain("Last verified: 2026-04-27");
  });

  it("drops empty/whitespace safety and privacy notes from citation facts", () => {
    const facts = buildEntryCitationFacts(
      {
        category: "skills",
        slug: "noisy-notes-skill",
        title: "Noisy Notes Skill",
        description: "Example skill.",
        safetyNotes: ["", "  ", "Writes to disk"],
        privacyNotes: ["Sends telemetry", "   "],
      } as any,
      { siteUrl: "https://heyclau.de" },
    );

    // Blank entries must not leak into the joined note lines.
    expect(facts).toContain("Safety notes: Writes to disk");
    expect(facts).toContain("Privacy notes: Sends telemetry");
    expect(facts).not.toContain("Safety notes:   ");
    expect(facts).not.toContain("Sends telemetry,");
  });

  it("does not emit SoftwareApplication until visible required fields exist", () => {
    expect(
      buildToolSoftwareApplicationJsonLd(
        {
          slug: "example-tool",
          title: "Example Tool",
          description: "Example tool listing.",
          websiteUrl: "https://example.com",
          pricingModel: "freemium",
          disclosure: "sponsored",
        },
        { siteUrl: "https://heyclau.de" },
      ),
    ).toBeNull();

    const toolJsonLd = buildToolSoftwareApplicationJsonLd(
      {
        slug: "example-tool",
        title: "Example Tool",
        description: "Example tool listing.",
        websiteUrl: "https://example.com",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        pricingModel: "freemium",
        disclosure: "sponsored",
      },
      { siteUrl: "https://heyclau.de" },
    );
    expect(toolJsonLd?.["@type"]).toBe("SoftwareApplication");
    expect(toolJsonLd?.additionalProperty.value).toBe("sponsored");
    expect(toolJsonLd?.aggregateRating).toBeUndefined();
    expect(toolJsonLd?.review).toBeUndefined();
  });

  it("emits JobPosting only for explicit real job data", () => {
    const realJobJsonLd = buildJobPostingJsonLd(
      {
        slug: "real-job",
        title: "AI Engineer",
        company: "Example",
        description:
          "Build Claude workflow systems for a verified employer listing with production AI integrations, source-backed role details, and developer-facing infrastructure ownership.",
        descriptionMd:
          "## Role brief\n\nOwn integrations across Claude workflow systems and developer-facing AI infrastructure for a team shipping production agent and MCP surfaces. The reviewed detail gives candidates enough context about responsibilities, requirements, source verification, and the employer-owned application path before they continue.",
        postedAt: "2026-04-26",
        expiresAt: "2026-05-26",
        applyUrl: "https://example.com/jobs/ai-engineer",
        sourceUrl: "https://example.com/jobs/ai-engineer",
        sourceCheckedAt: "2026-04-26",
        compensation: "$150K – $190K",
        equity: "Offered",
        bonus: "Performance bonus eligible",
        benefits: ["Health benefits", "Remote work"],
        responsibilities: [
          "Ship Claude integrations",
          "Maintain source-verified role detail",
        ],
        requirements: [
          "TypeScript experience",
          "Comfort with LLM developer tooling",
        ],
        isRemote: true,
        location: "Remote (US)",
      },
      { siteUrl: "https://heyclau.de" },
    );
    expect(realJobJsonLd?.["@type"]).toBe("JobPosting");
    expect(realJobJsonLd?.url).toBe("https://heyclau.de/jobs/real-job");
    expect(realJobJsonLd?.directApply).toBe(false);
    expect(realJobJsonLd?.baseSalary).toMatchObject({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: {
        "@type": "QuantitativeValue",
        minValue: 150000,
        maxValue: 190000,
        unitText: "YEAR",
      },
    });
    expect(realJobJsonLd?.jobBenefits).toBe("Health benefits; Remote work");
    expect(realJobJsonLd?.description).toContain(
      "Build Claude workflow systems",
    );
    expect(realJobJsonLd?.description).toContain("Role brief");
    expect(realJobJsonLd?.description).toContain(
      "Responsibilities: Ship Claude integrations Maintain source-verified role detail",
    );
    expect(realJobJsonLd?.description).toContain(
      "Requirements: TypeScript experience Comfort with LLM developer tooling",
    );
    expect(realJobJsonLd?.description).toContain("Equity: Offered.");
    expect(realJobJsonLd?.description).toContain(
      "Benefits: Health benefits; Remote work.",
    );
    expect(
      buildJobPostingJsonLd(
        {
          slug: "missing-date",
          title: "AI Engineer",
          company: "Example",
          description: "Build Claude workflows.",
          applyUrl: "https://example.com/jobs/ai-engineer",
        },
        { siteUrl: "https://heyclau.de" },
      ),
    ).toBeNull();
  });

  it("does not emit JobPosting JSON-LD for non-active jobs", () => {
    const baseJob = {
      slug: "status-job",
      title: "AI Engineer",
      company: "Example",
      description:
        "Build Claude workflow systems for a verified employer listing with production AI integrations, source-backed role details, and developer-facing infrastructure ownership.",
      descriptionMd:
        "## Role brief\n\nOwn integrations across Claude workflow systems and developer-facing AI infrastructure for a team shipping production agent and MCP surfaces. The reviewed detail gives candidates enough context about responsibilities, requirements, source verification, and the employer-owned application path before they continue.",
      postedAt: "2026-04-26",
      expiresAt: "2026-05-26",
      applyUrl: "https://example.com/jobs/ai-engineer",
      sourceUrl: "https://example.com/jobs/ai-engineer",
      sourceCheckedAt: "2026-04-26",
      location: "San Francisco, CA",
    };
    // An active job with the same payload still emits.
    expect(
      buildJobPostingJsonLd(
        { ...baseJob, status: "active" },
        { siteUrl: "https://heyclau.de" },
      ),
    ).not.toBeNull();
    // Closed / expired / archived / draft jobs must not be surfaced.
    for (const status of ["closed", "expired", "archived", "draft"]) {
      expect(
        buildJobPostingJsonLd(
          { ...baseJob, status },
          { siteUrl: "https://heyclau.de" },
        ),
      ).toBeNull();
    }
  });

  it("shares a k suffix across salary bounds and rejects inverted ranges", () => {
    const baseSalaryFor = (compensation: string) =>
      buildJobPostingJsonLd(
        {
          slug: "salary-range",
          title: "AI Engineer",
          company: "Example",
          description:
            "Build Claude workflow systems for a verified employer listing with production AI integrations, source-backed role details, and developer-facing infrastructure ownership.",
          descriptionMd:
            "## Role brief\n\nOwn integrations across Claude workflow systems and developer-facing AI infrastructure for a team shipping production agent and MCP surfaces. The reviewed detail gives candidates enough context about responsibilities, requirements, source verification, and the employer-owned application path before they continue.",
          postedAt: "2026-04-26",
          expiresAt: "2026-05-26",
          applyUrl: "https://example.com/jobs/ai-engineer",
          sourceUrl: "https://example.com/jobs/ai-engineer",
          sourceCheckedAt: "2026-04-26",
          isRemote: true,
          location: "Remote (US)",
          compensation,
        },
        { siteUrl: "https://heyclau.de" },
      )?.baseSalary;

    // A "k" suffix on only the upper bound applies to both endpoints.
    expect(baseSalaryFor("$150-190k")).toMatchObject({
      "@type": "MonetaryAmount",
      value: { minValue: 150000, maxValue: 190000 },
    });
    expect(baseSalaryFor("$80–120k")).toMatchObject({
      value: { minValue: 80000, maxValue: 120000 },
    });

    // Both endpoints suffixed still works.
    expect(baseSalaryFor("$150k-$190k")).toMatchObject({
      value: { minValue: 150000, maxValue: 190000 },
    });

    // Explicit values are not scaled again when paired with a shorthand bound.
    expect(baseSalaryFor("$150,000 - $190k")).toMatchObject({
      value: { minValue: 150000, maxValue: 190000 },
    });
    expect(baseSalaryFor("$150000-$190k")).toMatchObject({
      value: { minValue: 150000, maxValue: 190000 },
    });

    // Inverted ranges are rejected rather than emitting minValue > maxValue.
    expect(baseSalaryFor("$190-150k")).toBeUndefined();
    expect(baseSalaryFor("$190k-150k")).toBeUndefined();
  });
});

describe("entry page JSON-LD unification (#3926)", () => {
  const entryRouteSource = fs.readFileSync(
    path.join(repoRoot, "apps/web/src/routes/entry.$category.$slug.tsx"),
    "utf8",
  );

  it("generates entry schema through the registry helper, not a local copy", () => {
    expect(entryRouteSource).toContain("buildEntryJsonLd");
    expect(entryRouteSource).toContain('from "@heyclaude/registry/seo"');
    // The local duplicate of the type policy must not come back (drift guard).
    expect(entryRouteSource).not.toMatch(/function entrySchema\b/);
    expect(entryRouteSource).not.toContain("CODE_LIKE_CATEGORIES");
  });

  it("produces conservative, correctly-typed schema for the normalized client entry shape", () => {
    const byCat = (category: string) =>
      ENTRIES.find((entry) => entry.category === category);
    const cases: Array<[string, string]> = [
      ["guides", "TechArticle"],
      ["hooks", "SoftwareSourceCode"],
      ["mcp", "SoftwareSourceCode"],
      ["agents", "CreativeWork"],
    ];
    for (const [category, expectedType] of cases) {
      const entry = byCat(category);
      if (!entry) continue;
      const ld = buildEntryJsonLd(
        entry as Parameters<typeof buildEntryJsonLd>[0],
        { siteUrl: "https://heyclau.de" },
      );
      expect(ld["@type"], category).toBe(expectedType);
      expect(ld.url).toBe(`https://heyclau.de/entry/${category}/${entry.slug}`);
      // Never fabricate rich-result fields the registry policy forbids.
      const json = JSON.stringify(ld);
      for (const banned of [
        "aggregateRating",
        "ratingValue",
        "reviewCount",
        '"review"',
      ]) {
        expect(json, `${category} must omit ${banned}`).not.toContain(banned);
      }
    }
  });

  it("builds the entry node from the fresh entry, as the WebPage node is", () => {
    // The normalized entry drops the raw freshness dates; only freshEntry
    // (entry plus context.dates) carries them, so passing the bare entry let
    // dateModified fall back to a stale dateAdded beside a fresh WebPage node.
    expect(entryRouteSource).toContain("entryJsonLd(freshEntry)");
    expect(entryRouteSource).not.toContain("entryJsonLd(e)");
    // One value for both nodes, so a freshness date the WebPage builder
    // rejects as unparseable cannot leave the entry node with another date.
    expect(entryRouteSource).toContain(
      "const modifiedTime = entryWebPageDateModified(freshEntry);",
    );
    expect(entryRouteSource).toContain("dateModified: modifiedTime");
    // The header shows the same date the JSON-LD carries.
    expect(entryRouteSource).toContain(
      "const updated = entryWebPageDateModified({ ...entry, ...context.dates })",
    );
    expect(entryRouteSource).toContain("<span>updated {updated}</span>");
  });

  it.each([
    {},
    { reviewedAt: "2026-02-02" },
    { reviewedAt: "2026-02-02", verifiedAt: "2026-02-10T08:00:00.000Z" },
    {
      verifiedAt: "2026-02-10T08:00:00.000Z",
      repoUpdatedAt: "2026-03-15T12:00:00.000Z",
    },
    {
      repoUpdatedAt: "2026-03-15T12:00:00.000Z",
      contentUpdatedAt: "2026-04-01T00:00:00.000Z",
    },
  ])("gives the entry node the WebPage node's dateModified for %o", (dates) => {
    const entry = {
      category: "mcp",
      slug: "example",
      title: "Example",
      description: "Example entry.",
      author: "Ada",
      dateAdded: "2025-09-15",
      ...dates,
    };
    expect(
      buildEntryJsonLd(entry as Parameters<typeof buildEntryJsonLd>[0], {
        siteUrl: "https://heyclau.de",
      }).dateModified,
    ).toBe(
      entryWebPageDateModified(
        entry as Parameters<typeof entryWebPageDateModified>[0],
      ),
    );
  });
});

describe("index route ItemList completeness (#5593)", () => {
  const routeSource = (file: string) =>
    fs.readFileSync(path.join(repoRoot, "apps/web/src/routes", file), "utf8");

  it("builds the /tools ItemList from every rendered tool", () => {
    const source = routeSource("tools.index.tsx");
    // Drift guard: the JSON-LD must not re-introduce a cap that the visible
    // grid does not apply. The grid filters the same complete loader result.
    expect(source).toContain("itemListScript(");
    expect(source).toContain("loaderData.map(");
    expect(source).not.toMatch(
      /(?:loaderData|COMMERCIAL_TOOLS)\s*\.\s*slice\s*\(/,
    );

    // The emitted schema covers the whole array, so numberOfItems matches the
    // number of cards the page renders rather than a truncated prefix.
    const itemList = buildItemListJsonLd(
      COMMERCIAL_TOOLS.map((tool) => ({
        name: tool.name,
        url: `https://heyclau.de/entry/tools/${tool.slug}`,
      })),
      { name: "Claude tools" },
    );
    expect(itemList.numberOfItems).toBe(COMMERCIAL_TOOLS.length);
    expect(itemList.itemListElement).toHaveLength(COMMERCIAL_TOOLS.length);
    // Guards the specific regression: the old cap stopped at 30.
    expect(COMMERCIAL_TOOLS.length).toBeGreaterThan(30);
    expect(itemList.itemListElement.at(-1)?.position).toBe(
      COMMERCIAL_TOOLS.length,
    );
  });

  it("passes the whole collection into itemListScript on sibling index routes", () => {
    // /tools was the only index route truncating its ItemList. Assert on the
    // itemListScript argument itself rather than the whole file — several of
    // these routes legitimately slice elsewhere for UI previews.
    const cases: Array<[string, string]> = [
      ["best.index.tsx", "lists"],
      ["compare.index.tsx", "COMPARISONS"],
      ["contributors.index.tsx", "contributors"],
      ["integrations.index.tsx", "INTEGRATIONS"],
    ];
    // Its head gets the list with the data of the page.
    expect(routeSource("compare.index.tsx")).toContain(
      "itemListScript(loaderData?.pages ?? []",
    );
    for (const [file, collection] of cases) {
      const source = routeSource(file);
      expect(source, file).toContain("itemListScript(");
      expect(source, file).toContain(`${collection}.map(`);
      expect(source, file).not.toMatch(
        new RegExp(`${collection}\\s*\\.\\s*slice\\s*\\(`),
      );
    }
  });
});
