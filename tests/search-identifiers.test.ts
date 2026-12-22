import { describe, expect, it } from "vitest";

import { catalogSearch } from "@/lib/catalog-search";
import type { Entry } from "@/types/registry";
import {
  isCommandQuery,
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
      ["https://github.com/a/b/tree/main/src/c", "github.com/a/b/src/c"],
      ["https://github.com/a/b/blob/v2/c/README.md", "github.com/a/b/c"],
      ["https://www.npmjs.com/package/@a/b", "@a/b"],
      ["https://pypi.org/project/a-b/", "a-b"],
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
      ["docker run -i --rm -e TOKEN ghcr.io/a/b", ["github.com/a/b"]],
      ["uvx --from git+https://github.com/a/b c", ["github.com/a/b"]],
      ["npx -y skills add a/b --skill c", ["github.com/a/b"]],
      ["is https://mcp.linear.app/mcp listed", ["mcp.linear.app/mcp"]],
      ["postgres database", []],
      ["docker mcp", []],
      ["docker multi-stage build", []],
      ["npm audit", []],
      ["code-review agent", []],
    ] as [string, string[]][])
      expect(queryIdentifiers(query), query).toEqual(identifiers);
    expect(queryIdentifiers("https://a.dev/mcp ".repeat(50))).toHaveLength(5);
  });

  it("tells one address, package or command from words", () => {
    for (const query of [
      "https://mcp.linear.app/mcp",
      "mcp.linear.app",
      "@playwright/mcp@latest",
    ])
      expect(isIdentifierQuery(query), query).toBe(true);
    for (const query of [
      "npx -y firecrawl-mcp",
      "pnpm dlx a",
      "docker run a/b",
    ])
      expect(isCommandQuery(query), query).toBe(true);
    for (const query of ["npx", "docker swarm", "npm audit", "uv python"])
      expect(isCommandQuery(query), query).toBe(false);
    for (const query of [
      "ci/cd",
      "playwright",
      "docker mcp",
      "postgres database",
      "",
    ])
      expect(isIdentifierQuery(query), query).toBe(false);
  });
});

describe("namesEntry", () => {
  const fit = (query: string, entry: Parameters<typeof namesEntry>[1]) =>
    namesEntry(queryIdentifiers(query), entry);

  it("knows a server by its address, and other addresses of it", () => {
    const linear = {
      identifiers: ["mcp.linear.app/mcp"],
      documentationUrl: "https://linear.app/docs/mcp",
    };
    expect(fit("https://mcp.linear.app/mcp", linear)).toBe(2);
    expect(fit("https://linear.app/docs/mcp", linear)).toBe(2);
    for (const query of ["mcp.linear.app", "https://mcp.linear.app/sse"])
      expect(fit(query, linear), query).toBe(1);
    for (const query of [
      "https://mcp.linear.app/pricing",
      "https://linear.app/docs/other",
      "https://linear.app",
      "https://mcp.other.app/mcp",
    ])
      expect(fit(query, linear), query).toBe(0);
    // An organization or a project below the address.
    expect(fit("https://mcp.linear.app/mcp/my-team", linear)).toBe(1);
    // The host serves many projects, so only the whole address names one.
    const shared = { identifiers: ["server.smithery.ai/@a/b/mcp"] };
    expect(fit("https://server.smithery.ai/@a/b/mcp", shared)).toBe(2);
    expect(fit("https://server.smithery.ai/mcp", shared)).toBe(0);
    // The listing shows an address that ends with the reader's own part.
    const own = { identifiers: ["gitmcp.io/"] };
    expect(fit("https://gitmcp.io/a/b", own)).toBe(1);
    expect(fit("https://gitmcp.io", own)).toBe(2);
  });

  it("knows a server by its repository, and by its folder in one", () => {
    const own = { repoUrl: "https://github.com/microsoft/playwright-mcp" };
    expect(fit("https://github.com/microsoft/playwright-mcp", own)).toBe(2);
    expect(fit("ghcr.io/microsoft/playwright-mcp:v1", own)).toBe(2);
    expect(fit("https://github.com/microsoft/playwright-mcp/issues", own)).toBe(
      1,
    );
    expect(fit("https://github.com/microsoft/other", own)).toBe(0);
    expect(fit("https://github.com/microsoft", own)).toBe(0);
    expect(fit("github.com", own)).toBe(0);

    const servers = "https://github.com/modelcontextprotocol/servers";
    const fetch = { repoUrl: `${servers}/tree/main/src/fetch` };
    expect(fit(`${servers}/blob/main/src/fetch/README.md`, fetch)).toBe(2);
    expect(fit(servers, fetch)).toBe(1);
    expect(fit(`${servers}/tree/main/src/memory`, fetch)).toBe(0);
    // Other listings link this repository too, so a folder can be theirs.
    const whole = {
      repoUrl: servers,
      identifiers: ["=github.com/modelcontextprotocol/servers"],
    };
    expect(fit(servers, whole)).toBe(2);
    expect(fit(`${servers}/tree/main/src/memory`, whole)).toBe(0);
  });

  it("knows a package by its page", () => {
    const memory = {
      documentationUrl:
        "https://www.npmjs.com/package/@modelcontextprotocol/server-memory",
    };
    expect(fit("npx @modelcontextprotocol/server-memory", memory)).toBe(2);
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
    // All the words of the address, in the title.
    entry("mcp-linear-app-mcp", { title: "https mcp.linear.app/mcp" }),
    entry("linear", { identifiers: ["mcp.linear.app/mcp"] }),
    entry("git", { identifiers: ["mcp-server-git"] }),
  ]);
  const found = (q: string) => search({ q }).map(({ slug }) => slug);

  it("puts the server that a package or an address names first", () => {
    expect(found("https://mcp.linear.app/mcp")).toEqual([
      "linear",
      "mcp-linear-app-mcp",
    ]);
    expect(found("uvx mcp-server-git")).toEqual(["git"]);
    expect(found("https://mcp.unknown.dev/mcp")).toEqual([]);
  });
});
