import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { browseCard } from "@/data/browse-card";
import { ENTRIES } from "@/data/entries";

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
      ["mcp.linear.app/mcp"],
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
        mcp("b", {
          configSnippet: config({ command: "uvx", args: ["fastmcp", "run"] }),
        }),
        // This config shows a server of somebody else.
        mcp("c-gateway", {
          configSnippet: config({ url: "https://mcp.context7.com/mcp" }),
          installCommand: "npx c-gateway",
        }),
      ),
    ).toEqual([undefined, undefined, ["c-gateway"]]);
  });

  it("takes every place that names the server", () => {
    expect(
      identify(
        mcp("azure", {
          installCommand: "claude mcp add azure -- npx -y @azure/mcp@latest",
          configSnippet: config({ command: "uvx", args: ["azure-mcp"] }),
        }),
        // Some servers answer at the address of the documentation.
        mcp("livekit", {
          configSnippet: config({ url: "https://docs.livekit.io/mcp" }),
        }),
        // The config starts it here, and the page names its address.
        mcp("context7", {
          configSnippet: config({ command: "npx", args: ["context7-mcp"] }),
          body: "Or use https://mcp.context7.com/mcp, not https://mcp.a.dev/mcp.",
        }),
      ),
    ).toEqual([
      ["@azure/mcp", "azure-mcp"],
      ["docs.livekit.io/mcp"],
      ["context7-mcp", "mcp.context7.com/mcp"],
    ]);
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

describe("the identifiers of a listing", () => {
  const isLinear = (entry: { slug: string }) =>
    entry.slug === "linear-mcp-server";

  it("reach the search index and the cards that the website searches", () => {
    const index = JSON.parse(
      fs.readFileSync("apps/web/public/data/search-index.json", "utf8"),
    );
    for (const entries of [index.entries, ENTRIES.map(browseCard)])
      expect(entries.find(isLinear).identifiers).toContain(
        "mcp.linear.app/mcp",
      );
  });
});

describe("filterEntriesByQuery", () => {
  const entries = [
    mcp("other", { description: "Runs at https://other.example/mcp." }),
    mcp("linear", { identifiers: ["mcp.linear.app/mcp"] }),
    mcp("browserbase"),
  ];
  const slugs = (query: string) =>
    filterEntriesByQuery(entries, query).map((entry) => entry.slug);

  it("finds nothing for an address that is not listed", () => {
    expect(slugs("https://mcp.linear.app/mcp")).toEqual(["linear"]);
    expect(slugs("https://mcp.unknown.dev/mcp")).toEqual([]);
    expect(slugs("@unknown/mcp")).toEqual([]);
    // Words still fall back to a partial match, also next to a name.
    expect(slugs("linear unicorns")).toEqual(["linear"]);
    expect(
      slugs("compare https://mcp.linear.app/mcp with browserbase"),
    ).toEqual(["linear", "browserbase"]);
  });
});
