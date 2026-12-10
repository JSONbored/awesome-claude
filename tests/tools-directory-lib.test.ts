import { describe, expect, it } from "vitest";

import {
  filterTools,
  matchesToolQuery,
  needsDisclosureBadge,
  toolFamilies,
  toolFamilyCounts,
  toolPricingCounts,
} from "../apps/web/src/lib/tools-directory-lib";
import { COMMERCIAL_TOOLS } from "../apps/web/src/data/tools";
import type { CommercialTool } from "../apps/web/src/types/registry";

function tool(overrides: Partial<CommercialTool>): CommercialTool {
  return {
    slug: "demo",
    name: "Demo",
    tagline: "A demo tool.",
    description: "",
    websiteUrl: "https://example.com",
    pricingModel: "open-source",
    disclosure: "editorial",
    category: "agents",
    tags: [],
    dateAdded: "2026-01-01",
    ...overrides,
  };
}

describe("toolFamilies", () => {
  it("reads families from category and tags, allowing several", () => {
    expect(
      toolFamilies(
        tool({ category: "observability", tags: ["tracing", "evals"] }),
      ),
    ).toEqual(["evals"]);
    expect(
      toolFamilies(
        tool({ category: "agent-framework", tags: ["mcp", "memory"] }),
      ),
    ).toEqual(["agents", "mcp", "data"]);
    expect(
      toolFamilies(tool({ category: "launcher", tags: ["extensions"] })),
    ).toEqual([]);
  });

  it("does not match a family word inside a longer tag", () => {
    // "research" contains "search"; only the whole tag counts.
    expect(
      toolFamilies(tool({ category: "research-notes", tags: [] })),
    ).toEqual([]);
  });

  it("places nearly every listed tool in a family", () => {
    const orphans = COMMERCIAL_TOOLS.filter(
      (item) => toolFamilies(item).length === 0,
    );
    expect(orphans.length).toBeLessThanOrEqual(5);
  });
});

describe("filterTools", () => {
  const tools = [
    tool({
      slug: "b",
      name: "Beta",
      category: "browser-automation",
      pricingModel: "freemium",
    }),
    tool({
      slug: "a",
      name: "Alpha",
      category: "observability",
      tags: ["tracing"],
    }),
    tool({ slug: "z", name: "Zeta", category: "agents", featured: true }),
  ];

  it("puts featured tools first, then sorts by name", () => {
    expect(filterTools(tools, {}).map((item) => item.slug)).toEqual([
      "z",
      "a",
      "b",
    ]);
  });

  it("combines family, pricing and text filters", () => {
    expect(
      filterTools(tools, { family: "browser" }).map((item) => item.slug),
    ).toEqual(["b"]);
    expect(
      filterTools(tools, { pricing: "freemium" }).map((item) => item.slug),
    ).toEqual(["b"]);
    expect(filterTools(tools, { q: "trac" }).map((item) => item.slug)).toEqual([
      "a",
    ]);
    expect(
      filterTools(tools, { family: "evals", pricing: "freemium" }),
    ).toEqual([]);
  });

  it("ignores an unknown family instead of hiding everything", () => {
    expect(filterTools(tools, { family: "nope" })).toHaveLength(3);
  });
});

describe("matchesToolQuery", () => {
  it("requires every term, in any field", () => {
    const item = tool({
      name: "Langfuse",
      tagline: "Open-source LLM tracing",
      tags: ["evals"],
    });
    expect(matchesToolQuery(item, "langfuse evals")).toBe(true);
    expect(matchesToolQuery(item, "  ")).toBe(true);
    expect(matchesToolQuery(item, "langfuse browser")).toBe(false);
  });
});

describe("counts and disclosure", () => {
  it("counts families and pricing that occur, largest pricing first", () => {
    const tools = [
      tool({ category: "security" }),
      tool({ category: "security", pricingModel: "freemium" }),
      tool({ category: "security", pricingModel: "freemium" }),
    ];
    expect(toolFamilyCounts(tools)).toEqual([
      { id: "security", label: "Security & sandboxes", count: 3 },
    ]);
    expect(toolPricingCounts(tools)).toEqual([
      { id: "freemium", label: "Freemium", count: 2 },
      { id: "open-source", label: "Open source", count: 1 },
    ]);
  });

  it("badges only listings that are not editorial", () => {
    expect(needsDisclosureBadge("editorial")).toBe(false);
    expect(needsDisclosureBadge("sponsored")).toBe(true);
    expect(needsDisclosureBadge("affiliate")).toBe(true);
  });
});
