import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  stateReads: 0,
}));

// The Worker has no build output on disk.
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  readFile: async () => {
    throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
  },
}));

vi.mock("@/lib/cloudflare-env.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cloudflare-env.server")>()),
  getCloudflareBinding: (name: string) =>
    name === "ASSETS"
      ? {
          fetch: async () =>
            Response.json({
              entries: [
                {
                  category: "mcp",
                  slug: "a",
                  title: "A",
                  repoUrl: "https://github.com/o/a",
                },
                { category: "mcp", slug: "b", title: "B" },
              ],
            }),
        }
      : undefined,
}));

vi.mock("@/lib/source-repo-signals.server", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/source-repo-signals.server")
  >()),
  readSourceRepoSignalState: async () => {
    mocks.stateReads += 1;
    return {
      available: true,
      signals: new Map([["o/a", { stars: 42, forks: 3, repoUpdatedAt: null }]]),
    };
  },
}));

describe("search API source-repo signals", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.stateReads = 0;
  });

  it("ranks the shared index itself and applies signals to the returned page from one read a window", async () => {
    const { applySearchSourceRepoSignals, getSearchIndex, loadJsonDataFile } =
      await import("@/lib/content.server");
    const index = await getSearchIndex();
    // The documents are the shared artifact's own objects, whose prepared search text the ranking keeps.
    const envelope = await loadJsonDataFile<{ entries: unknown[] }>(
      "search-index.json",
    );
    expect(index).toBe(envelope.entries);

    const now = Date.UTC(2026, 10, 30, 18);
    const [withStars] = await applySearchSourceRepoSignals([index[0]!], now);
    expect(withStars?.repoStats?.stars).toBe(42);
    expect(index[0]).not.toBe(withStars);
    expect((index[0] as { repoStats?: unknown }).repoStats).toBeUndefined();

    await applySearchSourceRepoSignals([index[1]!], now + 60_000);
    expect(mocks.stateReads).toBe(1);
    await applySearchSourceRepoSignals([index[1]!], now + 6 * 60_000);
    expect(mocks.stateReads).toBe(2);
  });

  it("reads nothing for an empty page", async () => {
    const { applySearchSourceRepoSignals } =
      await import("@/lib/content.server");
    expect(await applySearchSourceRepoSignals([])).toEqual([]);
    expect(mocks.stateReads).toBe(0);
  });
});
