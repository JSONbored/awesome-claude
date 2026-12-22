import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { callRegistryTool } from "../packages/mcp/src/registry.js";
import {
  jsonSchemaForTool,
  parseOperationArguments,
} from "../packages/mcp/src/schemas.js";
import { searchDuplicateEntries } from "../packages/mcp/src/submissions.js";
import { repoRoot } from "./helpers/registry-fixtures";

type RegistryEntry = Record<string, unknown>;

// A draft is searched on its normalized fields, which needs the spec.
const submissionSpec = JSON.parse(
  fs.readFileSync(
    path.join(repoRoot, "apps/web/public/data/submission-spec.json"),
    "utf8",
  ),
);

function entry(overrides: RegistryEntry = {}): RegistryEntry {
  return {
    category: "mcp",
    slug: "airtable-mcp-server",
    title: "Airtable MCP",
    brandDomain: "",
    documentationUrl: "https://github.com/domdomegg/airtable-mcp-server",
    repoUrl: "https://github.com/domdomegg/airtable-mcp-server",
    ...overrides,
  };
}

describe("searchDuplicateEntries source-URL matching", () => {
  it("flags fuzzy similar-title matches like the web preflight", () => {
    const result = searchDuplicateEntries(
      [entry({ title: "Browser Automation MCP" })],
      { title: "Browser Automation Server" },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("similar_title");
  });

  it("flags URLs that point to the same GitHub repository", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          githubUrl: "https://github.com/example/browser-automation",
        }),
      ],
      {
        githubUrl:
          "https://github.com/example/browser-automation/tree/main/packages/mcp",
      },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("same_repo");
  });

  it("flags different URLs on the same non-generic source host", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          docsUrl: "https://docs.vendor.example.com/install",
        }),
      ],
      { docsUrl: "https://docs.vendor.example.com/guide" },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("same_host");
  });

  it("does not flag a host that several indexed entries already cite", () => {
    const shared = (slug: string) =>
      entry({
        slug,
        title: `Unrelated ${slug}`,
        documentationUrl: "",
        repoUrl: `https://github.com/example/${slug}`,
        docsUrl: `https://modelcontextprotocol.io/examples/${slug}`,
      });
    const result = searchDuplicateEntries(
      [shared("alpha"), shared("beta"), shared("gamma")],
      { docsUrl: "https://modelcontextprotocol.io/quickstart/server" },
    );
    expect(result.count).toBe(0);
  });

  it("still flags a host that fewer indexed entries cite than the shared bar", () => {
    const vendor = (slug: string) =>
      entry({
        slug,
        title: `Unrelated ${slug}`,
        documentationUrl: "",
        repoUrl: `https://github.com/example/${slug}`,
        docsUrl: `https://docs.vendor.example.com/${slug}`,
      });
    const result = searchDuplicateEntries([vendor("alpha"), vendor("beta")], {
      docsUrl: "https://docs.vendor.example.com/guide",
    });
    expect(result.count).toBe(2);
    for (const match of result.matches as Array<{ reasons: string[] }>) {
      expect(match.reasons).toContain("same_host");
    }
  });

  it("puts the plugin itself before the others in its marketplace", () => {
    const plugin = (slug: string) =>
      entry({
        category: "plugins",
        slug,
        title: `${slug} Plugin`,
        documentationUrl: "",
        repoUrl: `https://github.com/acme/market/tree/HEAD/plugins/${slug}`,
      });
    const all = ["alpha", "bravo", "charlie", "delta", "echo", "zebra"];
    const result = searchDuplicateEntries(all.map(plugin), {
      title: "Zebra",
      githubUrl: "https://github.com/acme/market/tree/main/plugins/zebra",
    });
    const slugs = (result.matches as Array<{ slug: string }>).map(
      (match) => match.slug,
    );
    expect(slugs).toEqual(["zebra", "alpha", "bravo", "charlie", "delta"]);
  });

  it("puts the entry that agrees in most first", () => {
    const servers = ["alpha", "bravo", "charlie", "delta", "echo", "zebra"].map(
      (slug) =>
        entry({
          slug,
          title: `${slug} Server`,
          documentationUrl: "",
          repoUrl: "https://github.com/acme/servers",
        }),
    );
    const result = searchDuplicateEntries(servers, {
      slug: "zebra",
      title: "zebra Server",
      githubUrl: "https://github.com/acme/servers",
    });
    expect((result.matches as Array<{ slug: string }>)[0].slug).toBe("zebra");
  });

  it("matches a trailing-slash variant against an indexed entry's repoUrl", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "https://github.com/domdomegg/airtable-mcp-server/",
    });
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");
  });

  it("matches a www-prefix + uppercase-host variant", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "https://www.GitHub.com/domdomegg/airtable-mcp-server",
    });
    expect(result.count).toBe(1);
  });

  it("matches a variant with utm_* and other tracking query params", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl:
        "https://github.com/domdomegg/airtable-mcp-server?utm_source=hn&campaign=launch&affiliate_id=42",
    });
    expect(result.count).toBe(1);
  });

  it("matches a variant with a #hash fragment", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "https://github.com/domdomegg/airtable-mcp-server#readme",
    });
    expect(result.count).toBe(1);
  });

  it("still matches the exact same URL (no regression)", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "https://github.com/domdomegg/airtable-mcp-server",
    });
    expect(result.count).toBe(1);
  });

  it("does not match an unrelated URL", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "https://github.com/some-other/repo",
    });
    expect(result.count).toBe(0);
  });

  it("does not match an unparseable URL (returns no match, doesn't throw)", () => {
    const result = searchDuplicateEntries([entry()], {
      sourceUrl: "not a url at all",
    });
    expect(result.count).toBe(0);
  });

  it("matches when the entry's matching URL lives only on downloadUrl", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          downloadUrl: "https://example.com/downloads/airtable.zip",
        }),
      ],
      { sourceUrl: "https://example.com/downloads/airtable.zip/" },
    );
    expect(result.count).toBe(1);
  });

  it("matches when the entry's matching URL lives only on websiteUrl", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          websiteUrl: "https://airtable-mcp.example",
        }),
      ],
      { sourceUrl: "https://www.airtable-mcp.example" },
    );
    expect(result.count).toBe(1);
  });

  it("matches when the entry's matching URL lives only on packageUrl", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          packageUrl: "https://www.npmjs.com/package/browser-automation-mcp",
        }),
      ],
      { sourceUrl: "https://www.npmjs.com/package/browser-automation-mcp/" },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");
  });

  it("matches when the entry's matching URL lives only on repositoryUrl", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          repositoryUrl: "https://github.com/example/browser-automation-mcp",
        }),
      ],
      { sourceUrl: "https://github.com/example/browser-automation-mcp/" },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");
  });

  it("matches when the entry's matching URL lives only in trustSignals.sourceUrls", () => {
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          trustSignals: {
            sourceUrls: [
              "https://docs.example.com/airtable",
              "https://blog.example.com/airtable-launch",
            ],
          },
        }),
      ],
      { sourceUrl: "https://docs.example.com/airtable/" },
    );
    expect(result.count).toBe(1);
  });

  it("accepts the new `sourceUrls` array and matches any candidate", () => {
    // First candidate is an unrelated repo; second normalizes (trailing slash
    // + utm_) to the indexed entry's `repoUrl`. Should match on the second
    // candidate. URL paths are case-sensitive per RFC 3986; only scheme/host
    // are case-insensitive, so the normalizer correctly does not fold case on
    // the path component.
    const result = searchDuplicateEntries([entry()], {
      sourceUrls: [
        "https://github.com/unrelated/repo",
        "https://github.com/domdomegg/airtable-mcp-server/?utm_source=test",
      ],
    });
    expect(result.count).toBe(1);
  });

  it("normalizes a trailing slash that sits before a surviving query string", () => {
    // `?ref=x` is a non-tracking param, so it is kept. The trailing slash on the
    // path must still be stripped (it sits before the `?`, so it is never the
    // last character of the serialized URL). Without pathname-level
    // normalization this would serialize as `.../airtable-mcp-server/?ref=x` and
    // fail to match the canonical entry URL.
    const result = searchDuplicateEntries(
      [
        entry({
          documentationUrl:
            "https://github.com/domdomegg/airtable-mcp-server?ref=x",
          repoUrl: "https://github.com/domdomegg/airtable-mcp-server?ref=x",
        }),
      ],
      {
        sourceUrl: "https://github.com/domdomegg/airtable-mcp-server/?ref=x",
      },
    );
    expect(result.count).toBe(1);
    expect(
      (result.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");
  });

  it("checks every advertised fielded URL arg against its matching entry field", () => {
    // Each fielded submission arg must be matched against the corresponding
    // indexed entry field — the previous test only proved `githubUrl`/`docsUrl`.
    // Trailing-slash variants are used so each case also exercises path
    // normalization, not just exact equality.
    const githubResult = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          githubUrl: "https://github.com/domdomegg/airtable-mcp-server",
        }),
      ],
      { githubUrl: "https://github.com/domdomegg/airtable-mcp-server/" },
    );
    expect(githubResult.count).toBe(1);
    expect(
      (githubResult.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");

    const docsResult = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "https://docs.example.com/airtable",
          repoUrl: "",
        }),
      ],
      { docsUrl: "https://docs.example.com/airtable/" },
    );
    expect(docsResult.count).toBe(1);
    expect(
      (docsResult.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");

    const downloadResult = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          downloadUrl: "https://example.com/downloads/airtable.zip",
        }),
      ],
      { downloadUrl: "https://example.com/downloads/airtable.zip/" },
    );
    expect(downloadResult.count).toBe(1);
    expect(
      (downloadResult.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");

    const websiteResult = searchDuplicateEntries(
      [
        entry({
          documentationUrl: "",
          repoUrl: "",
          websiteUrl: "https://airtable-mcp.example",
        }),
      ],
      { websiteUrl: "https://www.airtable-mcp.example/" },
    );
    expect(websiteResult.count).toBe(1);
    expect(
      (websiteResult.matches as Array<{ reasons: string[] }>)[0].reasons,
    ).toContain("source_url");
  });

  it("accepts sourceUrls and fielded URL args on the duplicates operation", () => {
    expect(() =>
      parseOperationArguments("submission.duplicates", {
        sourceUrls: ["https://github.com/domdomegg/airtable-mcp-server"],
        githubUrl: "https://github.com/domdomegg/airtable-mcp-server",
        docsUrl: "https://docs.example.com/airtable",
        downloadUrl: "https://example.com/downloads/airtable.zip",
        websiteUrl: "https://airtable-mcp.example",
      }),
    ).not.toThrow();

    // The tool takes the draft's fields and searches on every URL in them.
    const inputSchema = jsonSchemaForTool("submission_draft") as {
      properties?: { fields?: { properties?: Record<string, unknown> } };
    };
    expect(inputSchema.properties?.fields?.properties).toMatchObject({
      github_url: expect.any(Object),
      docs_url: expect.any(Object),
      source_url: expect.any(Object),
      download_url: expect.any(Object),
    });
  });

  it("finds a duplicate by a draft URL through the public MCP tool path", async () => {
    const result = await callRegistryTool(
      "submission_draft",
      {
        action: "duplicates",
        fields: {
          github_url: "https://github.com/domdomegg/airtable-mcp-server/",
        },
        duplicateLimit: 3,
      },
      {
        readJsonArtifact: async (relativePath: string) => {
          if (relativePath === "search-index.json") {
            return { entries: [entry()] };
          }
          if (relativePath === "submission-spec.json") return submissionSpec;
          throw new Error(`Unexpected artifact read: ${relativePath}`);
        },
      },
    );

    expect(result).toMatchObject({
      ok: true,
      count: 1,
      matches: [
        expect.objectContaining({
          reasons: expect.arrayContaining(["source_url"]),
        }),
      ],
    });
  });

  it("searches every draft URL through the public MCP tool path", async () => {
    const result = await callRegistryTool(
      "submission_draft",
      {
        action: "duplicates",
        fields: {
          github_url: "https://github.com/unrelated/repo",
          docs_url: "https://github.com/domdomegg/airtable-mcp-server/",
        },
        duplicateLimit: 3,
      },
      {
        readJsonArtifact: async (relativePath: string) => {
          if (relativePath === "search-index.json") {
            return { entries: [entry()] };
          }
          if (relativePath === "submission-spec.json") return submissionSpec;
          throw new Error(`Unexpected artifact read: ${relativePath}`);
        },
      },
    );

    expect(result).toMatchObject({
      ok: true,
      count: 1,
      matches: [
        expect.objectContaining({
          reasons: expect.arrayContaining(["source_url"]),
        }),
      ],
    });
  });

  it("returns count: 0 when no URL candidates are supplied", () => {
    const result = searchDuplicateEntries([entry()], {});
    expect(result.count).toBe(0);
  });
});
