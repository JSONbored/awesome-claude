import { describe, expect, it } from "vitest";

import { hostOf, sourceLink } from "../apps/web/src/lib/source-citations-lib";

describe("sourceLink", () => {
  const repo = "https://github.com/org/repo";
  const docs = "https://example.com/docs";
  const site = "https://example.com";

  it("names a repository, even when it is also the documentation", () => {
    const link = { label: "Source repository", href: repo };
    expect(sourceLink({ sourceUrl: repo, repoUrl: repo })).toEqual(link);
    expect(sourceLink({ repoUrl: repo })).toEqual(link);
    expect(
      sourceLink({ sourceUrl: repo, repoUrl: repo, docsUrl: repo }),
    ).toEqual(link);
    // A source that is neither the documentation nor the website.
    expect(sourceLink({ sourceUrl: repo, docsUrl: docs })).toEqual(link);
  });

  it("does not call the documentation or the website a repository", () => {
    expect(
      sourceLink({ sourceUrl: docs, docsUrl: docs, websiteUrl: site }),
    ).toBeUndefined();
    expect(sourceLink({ sourceUrl: site, websiteUrl: site })).toEqual({
      label: "Website",
      href: site,
    });
    expect(sourceLink({})).toBeUndefined();
  });
});

describe("hostOf", () => {
  it("returns undefined for an empty or missing url", () => {
    expect(hostOf(undefined)).toBeUndefined();
    expect(hostOf("")).toBeUndefined();
  });

  it("returns the host of a plain https url", () => {
    expect(hostOf("https://example.com/path?q=1")).toBe("example.com");
  });

  it("strips a leading www. prefix", () => {
    expect(hostOf("https://www.example.com")).toBe("example.com");
  });

  it("keeps non-www subdomains intact", () => {
    expect(hostOf("https://docs.example.com/x")).toBe("docs.example.com");
  });

  it("preserves a non-default port in the host", () => {
    expect(hostOf("http://localhost:3000/x")).toBe("localhost:3000");
  });

  it("returns the original string when the url cannot be parsed", () => {
    expect(hostOf("not a url")).toBe("not a url");
  });
});
