import { describe, expect, it } from "vitest";

import {
  entryRepositories,
  extractUrls,
  githubRepoOf,
  referralLinks,
  referralSignal,
  renderDestinationReport,
  repositoryNotes,
  scanRepository,
} from "../scripts/lib/destination-scan.mjs";

const NOW = Date.parse("2026-12-16T00:00:00Z");

describe("githubRepoOf", () => {
  it("reads the owner and repository from a GitHub URL", () => {
    expect(githubRepoOf("https://github.com/acme/tool")).toEqual({
      owner: "acme",
      repo: "tool",
    });
    expect(githubRepoOf("https://www.github.com/acme/tool.git")).toEqual({
      owner: "acme",
      repo: "tool",
    });
    expect(
      githubRepoOf("https://github.com/acme/tool/tree/main/packages/x"),
    ).toEqual({ owner: "acme", repo: "tool" });
  });

  it("returns null for anything that is not a repository on github.com", () => {
    expect(githubRepoOf("https://github.com/acme")).toBeNull();
    expect(githubRepoOf("http://github.com/acme/tool")).toBeNull();
    expect(githubRepoOf("https://gitlab.com/acme/tool")).toBeNull();
    expect(
      githubRepoOf("https://github.com.evil.example/acme/tool"),
    ).toBeNull();
    expect(githubRepoOf("https://github.com/ac me/to%2Fol")).toBeNull();
    expect(githubRepoOf("not a url")).toBeNull();
    expect(githubRepoOf(undefined)).toBeNull();
  });
});

describe("entryRepositories", () => {
  it("collects each source repository once", () => {
    expect(
      entryRepositories({
        repoUrl: "https://github.com/Acme/Tool",
        sourceUrl: "https://github.com/acme/tool",
        sourceUrls: ["https://github.com/acme/other", "https://example.com"],
        websiteUrl: "https://github.com/acme/website",
      }),
    ).toEqual([
      { owner: "Acme", repo: "Tool" },
      { owner: "acme", repo: "other" },
    ]);
    expect(entryRepositories({ sourceUrls: "https://github.com/a/b" })).toEqual(
      [],
    );
    expect(entryRepositories()).toEqual([]);
  });
});

describe("extractUrls", () => {
  it("finds Markdown and HTML links and trims trailing punctuation", () => {
    expect(
      extractUrls(
        'See [docs](https://example.com/docs). <a href="https://example.com/a?x=1&amp;ref=me">x</a> https://example.com/docs, and https://example.com/end.',
      ),
    ).toEqual([
      "https://example.com/docs",
      "https://example.com/a?x=1&ref=me",
      "https://example.com/end",
    ]);
    expect(extractUrls(null)).toEqual([]);
  });
});

describe("referralSignal", () => {
  it("names the referral parameter", () => {
    expect(
      referralSignal("https://railway.com/deploy/app?referralCode=HxrUPo"),
    ).toBe("parameter referralCode");
    expect(referralSignal("https://example.com/?via=sam")).toBe(
      "parameter via",
    );
    expect(referralSignal("https://example.com/pricing?ref=sam")).toBe(
      "parameter ref",
    );
  });

  it("recognizes referral short links and referral paths", () => {
    expect(referralSignal("https://m.do.co/c/abc123")).toBe("m.do.co link");
    expect(referralSignal("https://example.com/invite/abc123")).toBe(
      "referral path",
    );
    expect(referralSignal("https://example.com/referral/abc123")).toBe(
      "referral path",
    );
  });

  it("leaves ordinary links alone", () => {
    for (const url of [
      "https://railway.com/deploy/app",
      "https://github.com/acme/tool/blob/x/README.md?ref=main",
      "https://api.github.com/repos/acme/tool/contents/a?ref=v1",
      "https://img.shields.io/badge/x-y-green?ref=badge",
      "https://github.com/acme/tool/invite/abc",
      "https://example.com/?ref=",
      "https://example.com/?utm_source=github",
      "https://example.com/partners",
      "https://example.com/docs/referrals",
      "https://m.do.co/",
      "not a url",
    ]) {
      expect(referralSignal(url), url).toBe("");
    }
  });
});

describe("referralLinks", () => {
  it("lists only the referral links of a README", () => {
    expect(
      referralLinks(
        "[Deploy](https://railway.com/deploy/app?referralCode=HxrUPo) or read https://example.com/docs",
      ),
    ).toEqual([
      {
        url: "https://railway.com/deploy/app?referralCode=HxrUPo",
        reason: "parameter referralCode",
      },
    ]);
  });
});

describe("repositoryNotes", () => {
  it("says nothing about an established repository and owner", () => {
    expect(
      repositoryNotes(
        {
          repository: { created_at: "2025-01-01T00:00:00Z" },
          owner: { created_at: "2020-01-01T00:00:00Z" },
        },
        NOW,
      ),
    ).toEqual([]);
  });

  it("notes a new repository, a new account, an archive and a fork", () => {
    expect(
      repositoryNotes(
        {
          repository: {
            created_at: "2026-12-12T00:00:00Z",
            archived: true,
            fork: true,
          },
          owner: { created_at: "2026-12-15T00:00:00Z" },
        },
        NOW,
      ),
    ).toEqual([
      "Repository was created 4 days ago.",
      "Repository is archived.",
      "Repository is a fork.",
      "Owner account was created 1 day ago.",
    ]);
  });

  it("uses the thirty-day boundary and tolerates missing dates", () => {
    expect(
      repositoryNotes(
        {
          repository: { created_at: "2026-11-16T00:00:00Z" },
          owner: { created_at: "garbage" },
        },
        NOW,
      ),
    ).toEqual([]);
    expect(
      repositoryNotes(
        { repository: { created_at: "2026-12-15T00:00:00Z" }, owner: null },
        NOW,
      ),
    ).toEqual(["Repository was created 1 day ago."]);
  });

  it("reports a repository that could not be read", () => {
    expect(repositoryNotes({ repository: null }, NOW)).toEqual([
      "Repository could not be read. It may be private or gone.",
    ]);
    expect(repositoryNotes()).toHaveLength(1);
  });
});

describe("scanRepository", () => {
  const repo = { owner: "acme", repo: "tool" };

  it("combines repository notes and README links", () => {
    expect(
      scanRepository(
        {
          repo,
          repository: { created_at: "2026-12-10T00:00:00Z" },
          owner: { created_at: "2019-01-01T00:00:00Z" },
          readme: "https://example.com/?via=sam",
        },
        NOW,
      ),
    ).toEqual({
      repository: "acme/tool",
      notes: ["Repository was created 6 days ago."],
      referralLinks: [
        { url: "https://example.com/?via=sam", reason: "parameter via" },
      ],
    });
  });

  it("notes a missing README only when the repository exists", () => {
    const established = { created_at: "2020-01-01T00:00:00Z" };
    expect(
      scanRepository({ repo, repository: established, readme: null }, NOW)
        .notes,
    ).toEqual(["Repository has no README."]);
    expect(
      scanRepository({ repo, repository: null, readme: null }, NOW).notes,
    ).toEqual(["Repository could not be read. It may be private or gone."]);
  });
});

describe("renderDestinationReport", () => {
  it("says so when the pull request has no entry", () => {
    expect(renderDestinationReport()).toContain(
      "No content entry in this pull request.",
    );
  });

  it("lists findings per entry and repository", () => {
    const report = renderDestinationReport([
      {
        file: "content/mcp/a.mdx",
        repositories: [
          {
            repository: "acme/tool",
            notes: ["Repository was created 4 days ago."],
            referralLinks: [
              {
                url: "https://example.com/?via=`sam`\nx",
                reason: "parameter via",
              },
            ],
          },
          { repository: "acme/clean", notes: [], referralLinks: [] },
        ],
      },
      { file: "content/guides/b.mdx", repositories: [] },
    ]);
    expect(report).toContain("### `content/mcp/a.mdx`");
    expect(report).toContain(
      "- `acme/tool`:\n  - Repository was created 4 days ago.\n  - README link looks like a referral (parameter via): `https://example.com/?via= sam x`",
    );
    expect(report).toContain("- `acme/clean`: nothing to note.");
    expect(report).toContain(
      "### `content/guides/b.mdx`\n\n- Names no GitHub repository, so nothing was scanned.",
    );
  });
});
