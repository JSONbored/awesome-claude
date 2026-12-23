import { describe, expect, it } from "vitest";

import {
  pickAtlasEntry,
  scrubAtlasCredentialPlaceholders,
} from "../scripts/lib/atlas-entry.mjs";

describe("scrubAtlasCredentialPlaceholders", () => {
  it("replaces known credential placeholders inside strings", () => {
    expect(
      scrubAtlasCredentialPlaceholders(
        "connect via postgresql://user:password@host:port/database now",
      ),
    ).toBe(
      "connect via PostgreSQL connection URI with user, password, host, port, and database now",
    );
    expect(
      scrubAtlasCredentialPlaceholders("redis://:password@host:6379"),
    ).toBe("Redis connection URI with password authentication");
  });

  it("leaves unrelated strings untouched", () => {
    expect(scrubAtlasCredentialPlaceholders("just text")).toBe("just text");
  });

  it("recurses through arrays and plain objects", () => {
    expect(
      scrubAtlasCredentialPlaceholders({
        note: "redis://:password@host:6379",
        list: ["postgresql://user:password@localhost:5432/mydb", "keep"],
      }),
    ).toEqual({
      note: "Redis connection URI with password authentication",
      list: [
        "PostgreSQL connection URI stored in POSTGRES_CONNECTION_STRING",
        "keep",
      ],
    });
  });

  it("passes non-string, non-container values through unchanged", () => {
    expect(scrubAtlasCredentialPlaceholders(42)).toBe(42);
    expect(scrubAtlasCredentialPlaceholders(true)).toBe(true);
    expect(scrubAtlasCredentialPlaceholders(null)).toBe(null);
    expect(scrubAtlasCredentialPlaceholders(undefined)).toBe(undefined);
  });
});

describe("pickAtlasEntry", () => {
  it("derives repoStats from a repoUrl and scrubs nested credentials", () => {
    const result = pickAtlasEntry({
      category: "mcp",
      slug: "example",
      title: "Example",
      description: "uses redis://:password@host:6379 internally",
      repoUrl: "https://github.com/owner/repo",
      githubStars: 12,
      githubForks: 3,
      repoUpdatedAt: "2026-01-01",
      repoLicense: "MIT",
    });

    expect(result.description).toBe(
      "uses Redis connection URI with password authentication internally",
    );
    expect(result.repoStats).toEqual({
      repository: "owner/repo",
      url: "https://github.com/owner/repo",
      stars: 12,
      forks: 3,
      updatedAt: "2026-01-01",
      license: "MIT",
      appliesTo: "listing_source_repo",
      label: "Source repo",
    });
  });

  it("names the repository, not the folder of it that an entry links", () => {
    const repository = (repoUrl: string) =>
      pickAtlasEntry({ slug: "x", repoUrl }).repoStats?.repository;
    expect(
      repository("https://github.com/owner/repo/tree/HEAD/plugins/x"),
    ).toBe("owner/repo");
    expect(repository("https://gitlab.com/owner/repo")).toBe(
      "https://gitlab.com/owner/repo",
    );
  });

  it("builds repoStats from stats alone when there is no repoUrl", () => {
    const result = pickAtlasEntry({ slug: "x", githubStars: 5 });
    expect(result.repoStats).toEqual({
      repository: undefined,
      url: undefined,
      stars: 5,
      forks: undefined,
      updatedAt: undefined,
      appliesTo: "none",
      label: "Source repo",
    });
  });

  it("omits repoStats when there is no repo signal", () => {
    const result = pickAtlasEntry({ slug: "x" });
    expect(result.repoStats).toBeUndefined();
  });

  it("names the apps that an entry has a setup for", () => {
    const configSnippet = JSON.stringify({
      mcpServers: { x: { type: "sse", url: "https://x.dev/sse" } },
    });
    const server = { category: "mcp", slug: "x", configSnippet };
    // Codex takes no server of this kind.
    expect(pickAtlasEntry(server).platforms).toEqual([
      "claude-code",
      "claude-desktop",
      "cursor",
      "vscode",
      "windsurf",
      "gemini",
    ]);
    // A tag is no setup.
    expect(pickAtlasEntry({ ...server, tags: ["codex"] }).platforms).toEqual(
      pickAtlasEntry(server).platforms,
    );
    // An entry can say that its server supports fewer of them.
    const supportedPlatforms = ["claude-code", "cursor"];
    expect(pickAtlasEntry({ ...server, supportedPlatforms }).platforms).toEqual(
      supportedPlatforms,
    );
    expect(
      pickAtlasEntry({ category: "rules", slug: "x", body: "Be kind." })
        .platforms,
    ).toEqual(["claude-code", "codex", "cursor", "windsurf"]);
    expect(pickAtlasEntry({ category: "hooks", slug: "x" }).platforms).toBe(
      undefined,
    );
  });

  it("says whether one command installs the entry", () => {
    const command = (category: string, body = "Do it.") =>
      pickAtlasEntry({ category, slug: "x", title: "X", body })
        .installsByCommand;
    expect(command("rules")).toBe(true);
    expect(command("rules", "")).toBeUndefined();
    expect(command("guides")).toBeUndefined();
  });

  it("names the website where the entry links nothing else", () => {
    const websiteUrl = "https://a.dev";
    const { websiteUrl: shown } = pickAtlasEntry({ slug: "x", websiteUrl });
    expect(shown).toBe(websiteUrl);
    const documentationUrl = "https://docs.dev";
    expect(
      pickAtlasEntry({ slug: "x", websiteUrl, documentationUrl }).websiteUrl,
    ).toBeUndefined();
  });

  it("names a source where the entry has nothing but a list of them", () => {
    const sourceUrls = ["https://a.dev", "https://b.dev"];
    const documentationUrl = "https://docs.dev";
    expect(pickAtlasEntry({ slug: "x", sourceUrls }).sourceUrls).toEqual([
      "https://a.dev",
    ]);
    expect(
      pickAtlasEntry({ slug: "x", sourceUrls, documentationUrl }).sourceUrls,
    ).toBeUndefined();
  });
});
