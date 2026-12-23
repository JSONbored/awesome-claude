import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Counts = Record<string, unknown>;

const state = vi.hoisted(() => ({
  entries: [] as any[],
  votes: { available: true, counts: {} as Counts },
  community: { available: true, counts: {} as Counts },
  intent: { available: true, counts: {} as Counts },
  repoSignals: {} as Record<
    string,
    { githubStars?: number; repoUpdatedAt?: string }
  >,
  voteReads: 0,
  communityReads: 0,
  intentReads: 0,
  keysRead: 0,
}));

vi.mock("@/data/entries", () => ({ ENTRIES: state.entries }));
vi.mock("@/lib/votes", () => ({
  safeVoteCounts: (keys: string[]) => {
    state.voteReads += 1;
    state.keysRead += keys.length;
    return Promise.resolve(state.votes);
  },
}));
vi.mock("@/lib/community-signals", () => ({
  entryCommunityTarget: (category: string, slug: string) =>
    `entry:${category}/${slug}`,
  safeCommunitySignalCounts: (targets: unknown[]) => {
    state.communityReads += 1;
    state.keysRead += targets.length;
    return Promise.resolve(state.community);
  },
}));
vi.mock("@/lib/source-repo-signals.server", () => ({
  applySourceRepoSignals: (entries: Array<{ slug: string }>) =>
    Promise.resolve(
      entries.map((item) => ({
        ...item,
        ...(state.repoSignals[item.slug] ?? {}),
      })),
    ),
}));
vi.mock("@/lib/intent-events", () => ({
  safeIntentEventCounts: (keys: string[]) => {
    state.intentReads += 1;
    state.keysRead += keys.length;
    return Promise.resolve(state.intent);
  },
}));

function entry(slug: string, overrides: Record<string, unknown> = {}) {
  return {
    category: "mcp",
    slug,
    title: `Entry ${slug}`,
    description: "Public trending fixture",
    canonicalUrl: `https://heyclau.de/entry/mcp/${slug}`,
    platforms: ["claude-code"],
    platformCompatibility: [
      { platform: "claude-code", support: "native-skill" },
    ],
    tags: ["fixture"],
    dateAdded: "2026-12-08",
    downloadTrust: "external",
    verificationStatus: "unverified",
    trustSignals: { sourceStatus: "available" },
    ...overrides,
  };
}

const request = (path: string) =>
  new Request(`https://heyclau.de${path}`, {
    headers: { origin: "https://heyclau.de" },
  });

describe("/api/registry/trending", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.resetModules();
    state.repoSignals = {
      alpha: { githubStars: 2500, repoUpdatedAt: "2026-12-01T00:00:00Z" },
    };
    state.entries.length = 0;
    state.entries.push(
      entry("alpha"),
      entry("beta", {
        downloadTrust: "first-party",
        verificationStatus: "production",
      }),
      entry("skill", { category: "skills" }),
    );
    state.votes = {
      available: true,
      counts: { "mcp:beta": 3, "mcp:alpha": 1 },
    };
    state.community = {
      available: true,
      counts: { "entry:mcp/beta": { used: 1, works: 2, broken: 0 } },
    };
    state.intent = {
      available: true,
      counts: {
        "mcp:beta": { copy: 1, open: 1, install: 1, download: 0, vote: 0 },
      },
    };
    state.voteReads = 0;
    state.communityReads = 0;
    state.intentReads = 0;
    state.keysRead = 0;
  });

  it("ranks by momentum, leaves out first-party packages and ignores votes", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/trending");
    const response = await GET(
      request(
        "/api/registry/trending?category=mcp&platform=%20Claude%20&limit=2",
      ),
    );
    const body = await response.json();

    expect(body).toMatchObject({
      kind: "registry-trending",
      category: "mcp",
      platform: "claude",
      count: 1,
      signalsAvailable: { votes: true, community: true, intent: true },
    });
    // Engagement never ranks, so one entry is enough to know that it can be read.
    expect(state.keysRead).toBe(3);
    // beta has the votes, usage reports and intent, but it is first-party.
    expect(body.entries.map((item: { slug: string }) => item.slug)).toEqual([
      "alpha",
    ]);
    expect(body.entries[0]).toMatchObject({
      slug: "alpha",
      score: 40 + 12 + 20,
      reasons: ["added_this_week", "upstream_active_month", "popular_source"],
      trustSignals: { sourceStatus: "available" },
    });
    for (const entry of body.entries) {
      expect(entry).not.toHaveProperty("clientId");
      expect(entry).not.toHaveProperty("sessionId");
    }
  });

  it("still ranks by recency when engagement and repo state are unavailable", async () => {
    state.entries.length = 0;
    state.repoSignals = {};
    state.entries.push(
      entry("verified", { verificationStatus: "production" }),
      entry("first-party", {
        downloadTrust: "first-party",
        verificationStatus: "production",
      }),
      entry("dormant", {
        dateAdded: "2026-04-11",
        repoStats: {
          stars: 80_000,
          updatedAt: "2026-12-09T00:00:00Z",
          appliesTo: "directory_repo",
        },
      }),
    );
    state.votes = { available: false, counts: { "mcp:verified": 0 } };
    state.community = {
      available: false,
      counts: { "entry:mcp/verified": { used: 0, works: 0, broken: 0 } },
    };
    state.intent = {
      available: false,
      counts: {
        "mcp:verified": { copy: 0, open: 0, install: 0, download: 0, vote: 0 },
      },
    };

    const { GET } =
      await import("../apps/web/src/routes/api/registry/trending");
    const body = await (await GET(request("/api/registry/trending"))).json();

    expect(body.signalsAvailable).toEqual({
      votes: false,
      community: false,
      intent: false,
    });
    expect(body.entries).toEqual([
      expect.objectContaining({
        slug: "verified",
        score: 48,
        reasons: ["added_this_week", "production_verified"],
      }),
    ]);
  });

  it("splits the stars of a marketplace between its plugins", async () => {
    const stars = (repository: string) => ({
      dateAdded: "2026-12-08",
      repoStats: {
        repository,
        stars: 50_000,
        updatedAt: "2026-12-09T00:00:00Z",
        appliesTo: "listing_source_repo",
      },
    });
    state.repoSignals = {};
    state.entries.length = 0;
    state.entries.push(
      ...["a", "b", "c", "d", "e"].map((slug) =>
        entry(slug, { category: "plugins", ...stars("acme/market") }),
      ),
      entry("z", { category: "plugins", ...stars("acme/alone") }),
    );
    const { GET } =
      await import("../apps/web/src/routes/api/registry/trending");
    // The filter leaves out none of the six, and a limit does not change the split.
    const body = await (
      await GET(request("/api/registry/trending?category=plugins&limit=2"))
    ).json();
    expect(
      body.entries.map(({ slug, score }: { slug: string; score: number }) => [
        slug,
        score,
      ]),
    ).toEqual([
      ["z", 40 + 20 + 28],
      ["a", 40 + 20 + 24],
    ]);
  });

  it("rejects malformed query parameters before route execution", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/trending");
    const response = await GET(request("/api/registry/trending?limit=1000"));

    expect(response.status).toBe(400);
  });

  it("rejects unknown query parameters before route execution", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/trending");
    const response = await GET(
      request("/api/registry/trending?limit=1&cachebust=abc123"),
    );

    expect(response.status).toBe(400);
    expect(state.voteReads).toBe(0);
    expect(state.communityReads).toBe(0);
    expect(state.intentReads).toBe(0);
  });
});
