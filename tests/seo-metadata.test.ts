import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import categorySpec from "@heyclaude/registry/category-spec";
import { deriveSeoFields } from "@heyclaude/registry";
import { repoRoot } from "./helpers/registry-fixtures";

const bingReportedPaths = [
  "jobs",
  "agents",
  "mcp",
  "rules",
  "hooks",
  "statuslines",
  "skills",
  "commands",
  "about",
  "guides",
];

const staticMetadataPages = [
  "browse",
  "submit",
  "sponsor",
  "api-docs",
  "claim",
  "contributors",
  "ecosystem",
  "quality",
  "trending",
  "brief",
  "jobs/post",
  "validators",
  "validators/coverage",
  "validators/mcp-config",
  "validators/skill-package",
  "about",
];

function pageMetadataDescription(pagePath: string) {
  const routePath = pagePath.replaceAll("/", ".");
  // Index routes live as either `<path>.tsx` or `<path>.index.tsx` (the latter
  // when the path also has a `<path>.$param` sibling, e.g. contributors).
  const candidates = [
    path.join(repoRoot, `apps/web/src/routes/${routePath}.tsx`),
    path.join(repoRoot, `apps/web/src/routes/${routePath}.index.tsx`),
  ];
  const routeFile =
    candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[0];
  const source = fs.readFileSync(routeFile, "utf8");
  const inlineDescription = source.match(
    /\{\s*name:\s*"description",\s*content:\s*["`]([^"`]+)["`]/,
  )?.[1];
  if (inlineDescription) return inlineDescription;

  const contentBlock = source.match(
    /\{\s*name:\s*"description",\s*content:\s*\n\s*["`]([^"`]+)["`]/,
  )?.[1];
  // Some pages use the same text for search engines and for previews of a link.
  return (
    contentBlock ?? source.match(/^const DESCRIPTION =\s*"([^"]+)";$/m)?.[1]
  );
}

function seoClusterDescription(slug: string) {
  const source = fs.readFileSync(
    path.join(repoRoot, "apps/web/src/data/seo-cluster-definitions.ts"),
    "utf8",
  );
  const start = source.indexOf(`slug: "${slug}"`);
  expect(start, slug).toBeGreaterThanOrEqual(0);
  const block = source.slice(start, source.indexOf("},", start));
  return block.match(/seoDescription:\s*"([^"]+)"/)?.[1];
}

function allSeoClusterDescriptions() {
  const source = fs.readFileSync(
    path.join(repoRoot, "apps/web/src/data/seo-cluster-definitions.ts"),
    "utf8",
  );
  return [...source.matchAll(/seoDescription:\s*"([^"]+)"/g)].map(
    (match) => match[1],
  );
}

describe("SEO metadata snippets", () => {
  it("defines search-length category descriptions for indexable category pages", () => {
    for (const category of categorySpec.categoryOrder) {
      const description = categorySpec.categories[category]?.seoDescription;
      expect(description, category).toBeTruthy();
      expect(description.length, category).toBeGreaterThanOrEqual(120);
      expect(description.length, category).toBeLessThanOrEqual(170);
    }

    for (const path of bingReportedPaths.filter(
      (item) => item !== "jobs" && item !== "about",
    )) {
      expect(
        categorySpec.categories[path]?.seoDescription.length,
      ).toBeGreaterThanOrEqual(120);
    }
  });

  it("expands short imported entry descriptions into bounded SEO snippets", () => {
    const seo = deriveSeoFields(
      {
        title: "Hugging Face MCP Server",
        description:
          "Access Hugging Face Hub and Gradio AI applications Discover tools for AI development.",
      },
      "mcp",
    );

    expect(seo.seoDescription.length).toBeGreaterThanOrEqual(120);
    expect(seo.seoDescription.length).toBeLessThanOrEqual(160);
    expect(seo.seoDescription).toContain("HeyClaude");
  });

  it("keeps static and growth-page meta descriptions in the Bing-friendly range", () => {
    for (const pagePath of staticMetadataPages) {
      const description = pageMetadataDescription(pagePath);
      expect(description, pagePath).toBeTruthy();
      expect(description!.length, pagePath).toBeGreaterThanOrEqual(35);
      expect(description!.length, pagePath).toBeLessThanOrEqual(180);
    }

    const mcpServersDescription = seoClusterDescription("mcp-servers");
    expect(mcpServersDescription).toBeTruthy();
    expect(mcpServersDescription!.length).toBeGreaterThanOrEqual(120);
    expect(mcpServersDescription!.length).toBeLessThanOrEqual(160);

    const clusterDescriptions = allSeoClusterDescriptions();
    expect(clusterDescriptions.length).toBeGreaterThanOrEqual(25);
    for (const description of clusterDescriptions) {
      expect(description.length, description).toBeGreaterThanOrEqual(100);
      expect(description.length, description).toBeLessThanOrEqual(170);
    }
  });

  it("preserves distinct tech keywords through deriveSeoFields", () => {
    const { keywords } = deriveSeoFields(
      {
        title: "C++ Helper",
        keywords: ["c++", "c#", "css", ".net", "node.js", "f#"],
      },
      "tools",
    );

    // +, #, and . are meaningful, so each tech keyword survives distinctly
    // instead of collapsing (c++ and c# both becoming a single "c").
    expect(keywords).toEqual(
      expect.arrayContaining(["c++", "c#", "css", ".net", "node.js", "f#"]),
    );
    expect(keywords).not.toContain("c");
    expect(keywords).not.toContain("node js");

    // Case-insensitive and hyphen/space dedup still collapse equivalents.
    const deduped = deriveSeoFields(
      {
        title: "Tool",
        keywords: ["Claude", "claude", "objective-c", "objective c"],
      },
      "tools",
    ).keywords;
    expect(deduped.filter((keyword) => keyword === "claude")).toHaveLength(1);
    expect(deduped.filter((keyword) => keyword === "objective-c")).toHaveLength(
      1,
    );
  });
});
