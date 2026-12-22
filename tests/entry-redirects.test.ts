import fs from "node:fs";
import path from "node:path";
import { historicalEntryResponse } from "@/lib/historical-entry.server";
import { RETIRED_ENTRIES } from "@/lib/entry-redirects";
import { describe, expect, it } from "vitest";

import { ENTRY_REDIRECTS, getEntryRedirectTarget } from "@/lib/entry-redirects";

describe("entry consolidation redirects", () => {
  it("resolves a removed entry to its surviving canonical target", () => {
    expect(
      getEntryRedirectTarget("skills", "mintlify-documentation-automation"),
    ).toEqual({
      category: "commands",
      slug: "mintlify-docs",
    });
  });

  it("returns null for entries that are not consolidated", () => {
    expect(getEntryRedirectTarget("commands", "mintlify-docs")).toBeNull();
    expect(getEntryRedirectTarget("skills", "some-live-skill")).toBeNull();
  });

  it("never points a redirect back at itself (no redirect loops)", () => {
    for (const [from, to] of Object.entries(ENTRY_REDIRECTS)) {
      expect(from).not.toBe(`${to.category}/${to.slug}`);
      // The target must not itself be a redirect source (single-hop only).
      expect(ENTRY_REDIRECTS[`${to.category}/${to.slug}`]).toBeUndefined();
    }
  });
});

describe("old directory links", () => {
  const exists = (key: string) =>
    fs.existsSync(path.resolve("content", key + ".mdx"));
  const answer = (path: string, method = "GET") =>
    historicalEntryResponse(
      new Request("https://heyclau.de" + path, { method }),
    );
  it("preserves sponsorship campaigns in one hop and leaves assets alone", () => {
    const query = "?utm_source=weekly%20brief&ref=a&ref=b";
    for (const path of [
      "/advertise",
      "/advertise/",
      "/sponsors",
      "/sponsors/",
    ]) {
      for (const method of ["GET", "HEAD"]) {
        const response = answer(path + query, method);
        expect(response?.status).toBe(301);
        expect(response?.headers.get("location")).toBe("/sponsor" + query);
        expect(response?.body).toBeNull();
      }
      expect(answer(path, "POST")).toBeNull();
    }
    expect(answer("/sponsor")).toBeNull();
    expect(answer("/sponsors/example.svg")).toBeNull();
  });

  it("serves moved listings in one hop for either URL", () => {
    for (const [key, to] of Object.entries(ENTRY_REDIRECTS)) {
      const target = to.category + "/" + to.slug;
      expect(exists(key)).toBe(false);
      expect(exists(target)).toBe(true);
      expect(RETIRED_ENTRIES.has(key)).toBe(false);
      for (const prefix of ["/", "/entry/"]) {
        const res = answer(prefix + key + "?ref=test");
        expect(res?.status).toBe(301);
        expect(res?.headers.get("location")).toBe("/entry/" + target);
      }
      const text = answer("/" + key + "/llms.txt");
      expect(text?.status).toBe(301);
      expect(text?.headers.get("location")).toBe(`/${target}/llms.txt`);
      expect(answer("/entry/" + key + "/llms.txt")).toBeNull();
    }
    const [retired] = RETIRED_ENTRIES;
    expect(answer("/" + retired + "/llms.txt")).toBeNull();
  });
  it("gives users a category link and crawlers a 410 for retired URLs", async () => {
    for (const key of RETIRED_ENTRIES) {
      expect(exists(key)).toBe(false);
      for (const prefix of ["/", "/entry/"]) {
        const url = prefix + key;
        const res = answer(url);
        expect(res?.status).toBe(410);
        expect(res?.headers.get("x-robots-tag")).toBe("noindex");
        const html = await res?.text();
        expect(html).toContain('href="/' + key.split("/")[0] + '"');
        expect(html).not.toContain(key);
        expect(answer(url + "/", "HEAD")?.body).toBeNull();
        expect(answer(url, "POST")).toBeNull();
      }
    }
  });
  it("leaves active pages, typos and data endpoints alone", () => {
    for (const path of [
      "/mcp/github-mcp-server",
      "/entry/mcp/not-an-entry",
      "/api/registry/entries/mcp/dark-money-mcp-server",
      "/",
      "/mcp",
    ])
      expect(answer(path)).toBeNull();
  });
});
