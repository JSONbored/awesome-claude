import { describe, expect, it } from "vitest";
import {
  accessFacets,
  changeAccessQuery,
  splitAccessQuery,
} from "../apps/web/src/lib/access-facets";
import { catalogSearch } from "../apps/web/src/lib/catalog-search";
import type { Entry } from "../apps/web/src/types/registry";
import { configProblem } from "../packages/mcp/src/draft-config.js";

const fixture = (extra: Partial<Entry> = {}) =>
  ({
    category: "mcp",
    title: "Example CRM",
    slug: "example",
    platforms: [],
    tags: [],
    description: "Integrate Claude",
    ...extra,
  }) as Entry;
const config = (server: object) =>
  JSON.stringify({ mcpServers: { example: server } });
describe("Access and cost", () => {
  it("applies multiple disclosures with text and excludes unknowns", () => {
    const remote = fixture({
      configSnippet: config({ type: "http", url: "https://example.com" }),
      prerequisites: ["OAuth 2.1", "Paid credits"],
      safetyNotes: "Tools can write files.",
    });
    const local = fixture({
      configSnippet: config({ command: "node" }),
      safetyNotes: "All tools are read-only.",
    });
    const all = catalogSearch([remote, local, fixture()]);
    expect(
      all.search({
        q: "connect Claude to my CRM run:remote auth:oauth cost:metered access:write",
      }),
    ).toEqual([remote]);
    expect(all.filterSearchEntries({ q: "run:stdio access:read" })).toEqual([
      local,
    ]);
    expect(all.countSearchResults({ q: "has:package" })).toBe(0);
    expect([
      ...accessFacets(
        fixture({ configSnippet: "{", description: "No free tier" }),
      ),
    ]).toEqual([]);
  });
  it("keeps all terms except the changed group", () => {
    const q = changeAccessQuery(
      "crm run:stdio auth:key",
      { "run:stdio": 1 },
      "run:remote",
    );
    expect(splitAccessQuery(q)).toEqual({
      selected: ["auth:key", "run:remote"],
      text: "crm",
    });
    expect(changeAccessQuery(q, { "run:remote": 1 }, "")).toBe("crm auth:key");
  });
  it("does not imply package checks from a listing review", () => {
    const e = fixture({
      maintainerReviewDate: "2026-01-02",
      reviewedBy: "reviewer",
      usageSnippet: "Read a task",
      pricingModel: "free",
    });
    expect(
      accessFacets(fixture({ reviewedAt: "2026-01-02" })).has("has:review"),
    ).toBe(false);
    expect([...accessFacets(e)]).toEqual([
      "cost:free",
      "has:example",
      "has:review",
    ]);
  });
});
describe("Copyable configuration", () => {
  it.each([
    "",
    "{",
    "[]",
    "{}",
    config({ url: "https://example.org" }),
    config({ type: "http", url: "http://example.org" }),
    config({ type: "http", url: "bad" }),
    config({ command: "x", env: [] }),
    config({ command: "x", args: [1] }),
    config({ command: "x", type: "http" }),
  ])("rejects malformed configuration %s", (input) =>
    expect(configProblem(input)).toBeTruthy(),
  );
  it.each([
    config({ type: "http", url: "https://example.org/mcp" }),
    config({ type: "sse", url: "http://localhost:3000" }),
    config({ command: "node", args: ["example.js"] }),
  ])("accepts %s", (input) => expect(configProblem(input)).toBe(""));
});
