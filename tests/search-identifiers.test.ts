import { describe, expect, it } from "vitest";

import { catalogSearch } from "@/lib/catalog-search";
import type { Entry } from "@/types/registry";
import {
  isIdentifierQuery,
  namesEntry,
  queryIdentifiers,
  registryIdentifier,
} from "../packages/mcp/src/search-identifiers.js";

describe("registryIdentifier", () => {
  it("brings two forms of one name together", () => {
    for (const [value, identifier] of [
      ["https://mcp.linear.app/mcp/?team=1#x", "mcp.linear.app/mcp"],
      ["https://www.Example.com", "example.com"],
      ["@Playwright/mcp@latest", "@playwright/mcp"],
      ["mcp-server-git==1.0", "mcp-server-git"],
      ["ghcr.io/a/b:v1", "ghcr.io/a/b"],
      ["https://github.com/a/b.git", "github.com/a/b"],
      [undefined, ""],
    ])
      expect(registryIdentifier(value), value).toBe(identifier);
  });
});

describe("queryIdentifiers", () => {
  it("finds the packages and addresses in a query", () => {
    for (const [query, identifiers] of [
      ["firecrawl-mcp", ["firecrawl-mcp"]],
      ["npx -y firecrawl-mcp@latest --port 3000", ["firecrawl-mcp"]],
      ["uvx mcp-server-git", ["mcp-server-git"]],
      ["docker run -i ghcr.io/a/b", ["github.com/a/b"]],
      ["is https://mcp.linear.app/mcp listed", ["mcp.linear.app/mcp"]],
      ["postgres database", []],
      ["docker mcp", []],
      ["code-review agent", []],
    ] as [string, string[]][])
      expect(queryIdentifiers(query), query).toEqual(identifiers);
  });

  it("tells an address or a scoped package from words", () => {
    for (const query of [
      "https://mcp.linear.app/mcp",
      "mcp.linear.app",
      "@playwright/mcp@latest",
    ])
      expect(isIdentifierQuery(query), query).toBe(true);
    for (const query of ["ci/cd", "playwright", "postgres database", ""])
      expect(isIdentifierQuery(query), query).toBe(false);
  });
});

describe("namesEntry", () => {
  it("knows an entry by its repository too", () => {
    const entry = { repoUrl: "https://github.com/microsoft/playwright-mcp" };
    const named = (query: string) => namesEntry(queryIdentifiers(query), entry);
    expect(named("https://github.com/microsoft/playwright-mcp/issues")).toBe(
      true,
    );
    expect(named("ghcr.io/microsoft/playwright-mcp:v1")).toBe(true);
    expect(named("https://github.com/microsoft/other")).toBe(false);
    expect(named("github.com")).toBe(false);
  });
});

describe("the search of the website", () => {
  const entry = (slug: string, fields: Partial<Entry> = {}) =>
    ({
      category: "mcp",
      slug,
      title: slug,
      description: "",
      tags: [],
      platforms: [],
      dateAdded: "2026-01-01",
      ...fields,
    }) as unknown as Entry;
  const { search } = catalogSearch([
    entry("notes", { description: "Works with mcp linear app and git." }),
    entry("linear", { identifiers: ["mcp.linear.app/mcp", "mcp.linear.app"] }),
    entry("git", { identifiers: ["mcp-server-git"] }),
  ]);
  const found = (q: string) => search({ q }).map(({ slug }) => slug);

  it("puts the server that a package or an address names first", () => {
    expect(found("https://mcp.linear.app/mcp")[0]).toBe("linear");
    expect(found("uvx mcp-server-git")).toEqual(["git"]);
    expect(found("https://mcp.unknown.dev/mcp")).toEqual([]);
  });
});
