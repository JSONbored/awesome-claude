import { describe, expect, it } from "vitest";

import { filterEntriesByQuery } from "../packages/mcp/src/registry-search-delegate-lib.js";
import { addIdentifiers } from "../scripts/lib/entry-identifiers.mjs";

const mcp = (slug: string, fields: object = {}) => ({
  category: "mcp",
  slug,
  title: slug,
  ...fields,
});
const config = (server: object) =>
  JSON.stringify({ mcpServers: { it: server } });

/** The identifiers that each of `entries` gets. */
function identify(...entries: Record<string, unknown>[]) {
  addIdentifiers(entries);
  return entries.map((entry) => entry.identifiers);
}

describe("addIdentifiers", () => {
  it("names a server by its package and its address", () => {
    expect(
      identify(
        mcp("playwright", {
          configSnippet: config({
            command: "npx",
            args: ["-y", "@playwright/mcp@latest"],
          }),
        }),
        mcp("linear", {
          installCommand:
            "claude mcp add --transport http linear https://mcp.linear.app/mcp",
        }),
        mcp("no-setup"),
        {
          category: "skills",
          slug: "a-skill",
          installCommand: "npx skills add https://a.example.org/x",
        },
      ),
    ).toEqual([
      ["@playwright/mcp"],
      ["mcp.linear.app/mcp", "mcp.linear.app"],
      undefined,
      undefined,
    ]);
  });

  it("leaves out what is no server of the entry", () => {
    expect(
      identify(
        mcp("a", {
          configSnippet: config({ url: "http://localhost:3000/mcp" }),
          installCommand: [
            "git clone https://github.com/a/b",
            "curl https://docs.a.dev/setup",
            "npx your-package-name",
            "open https://${HOST}/mcp",
          ].join("\n"),
        }),
        // The host serves many projects, so only the whole address names one.
        mcp("b", {
          configSnippet: config({
            url: "https://server.smithery.ai/@b/tool/mcp",
          }),
        }),
      ),
    ).toEqual([undefined, ["server.smithery.ai/@b/tool/mcp"]]);
  });

  it("gives an example that several entries show to the one it belongs to", () => {
    const configSnippet = config({ command: "uvx", args: ["mcp-server-time"] });
    expect(
      identify(
        mcp("some-proxy", { configSnippet }),
        mcp("time-mcp-server", { configSnippet }),
      ),
    ).toEqual([undefined, ["mcp-server-time"]]);
  });
});

describe("filterEntriesByQuery", () => {
  const entries = [
    mcp("other", { description: "Runs at https://other.example/mcp." }),
    mcp("linear", { identifiers: ["mcp.linear.app"] }),
  ];
  const slugs = (query: string) =>
    filterEntriesByQuery(entries, query).map((entry) => entry.slug);

  it("finds nothing for an address that is not listed", () => {
    expect(slugs("https://mcp.linear.app/mcp")).toEqual(["linear"]);
    expect(slugs("https://mcp.unknown.dev/mcp")).toEqual([]);
    expect(slugs("@unknown/mcp")).toEqual([]);
    // Words still fall back to a partial match.
    expect(slugs("linear unicorns")).toEqual(["linear"]);
  });
});
