import { beforeEach, describe, expect, it, vi } from "vitest";

const getSiteDbMock = vi.hoisted(() => vi.fn());
const getEntryMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({ getSiteDb: getSiteDbMock }));
vi.mock("@/lib/content.server", () => ({
  getEntry: getEntryMock,
  isSafeContentPathPart: (value: string) => /^[a-z0-9-]+$/.test(value),
}));
vi.mock("@/data/entries", () => ({
  ENTRIES: [
    {
      category: "mcp",
      slug: "a",
      title: "Server A",
      repoUrl: "https://github.com/github/github-mcp-server",
    },
    { category: "rules", slug: "c", title: "Rule C" },
  ],
}));

/** A fake D1 that answers every query with the given rows. */
function dbWith(rows: unknown[]) {
  const statement = { all: async () => ({ results: rows }) };
  return { prepare: () => ({ ...statement, bind: () => statement }) };
}

const get = (url: string) =>
  new Request(url, { headers: { origin: "https://heyclau.de" } });

describe("GET /api/registry/entries/{category}/{slug}/activity", () => {
  beforeEach(() => {
    getSiteDbMock.mockReset();
    getEntryMock.mockReset();
  });

  it("returns the entry's series and direction", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/entries/$category/$slug/activity");
    getEntryMock.mockResolvedValue({ category: "mcp", slug: "a" });
    const today = new Date().toISOString().slice(0, 10);
    getSiteDbMock.mockReturnValue(
      dbWith([{ day: today, event_type: "copy", count: 6 }]),
    );

    const response = await GET(
      get("https://heyclau.de/api/registry/entries/mcp/a/activity?days=7"),
      { params: { category: "mcp", slug: "a" } },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("max-age=300");
    const body = await response.json();
    expect(body).toMatchObject({
      kind: "registry-entry-activity",
      entry: "mcp/a",
      available: true,
      windowDays: 7,
      total: 6,
      trend: "rising",
    });
    expect(body.daily).toHaveLength(7);
  });

  it("answers 404 for an entry that is not listed and 400 for an unknown window", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/entries/$category/$slug/activity");
    getEntryMock.mockResolvedValue(null);
    const missing = await GET(
      get("https://heyclau.de/api/registry/entries/mcp/nope/activity"),
      {
        params: { category: "mcp", slug: "nope" },
      },
    );
    expect(missing.status).toBe(404);

    getEntryMock.mockResolvedValue({ category: "mcp", slug: "a" });
    const badWindow = await GET(
      get("https://heyclau.de/api/registry/entries/mcp/a/activity?days=14"),
      { params: { category: "mcp", slug: "a" } },
    );
    expect(badWindow.status).toBe(400);
  });
});

describe("GET /api/registry/activity", () => {
  beforeEach(() => {
    getSiteDbMock.mockReset();
  });

  it("lists only entries that are in the directory", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/activity");
    getSiteDbMock.mockReturnValue(
      dbWith([
        { entry_key: "mcp:a", current: 20, previous: 5 },
        { entry_key: "rules:c", current: 2, previous: 12 },
        { entry_key: "mcp:retired", current: 90, previous: 0 },
      ]),
    );
    const response = await GET(
      get("https://heyclau.de/api/registry/activity?days=7&limit=5"),
      {
        params: {},
      },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.available).toBe(true);
    expect(body.popular.map((item: { slug: string }) => item.slug)).toEqual([
      "a",
      "c",
    ]);
    expect(body.rising[0]).toMatchObject({
      category: "mcp",
      slug: "a",
      title: "Server A",
      iconUrl: "https://heyclau.de/entry-icons/gh/github.webp",
    });
    expect(body.falling[0]).toMatchObject({ slug: "c", changePercent: -83 });
    expect(body.falling[0]).not.toHaveProperty("iconUrl");
  });

  it("reports unavailable without a database", async () => {
    const { GET } =
      await import("../apps/web/src/routes/api/registry/activity");
    getSiteDbMock.mockReturnValue(null);
    const body = await (
      await GET(get("https://heyclau.de/api/registry/activity"), { params: {} })
    ).json();
    expect(body).toMatchObject({
      available: false,
      windowDays: 30,
      popular: [],
    });
  });
});
