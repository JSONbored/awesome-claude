import { describe, expect, it } from "vitest";

import { bestIndexPage, bestListPage } from "@/data/best-pages";
import {
  contributorIndexPage,
  contributorPage,
} from "@/data/contributor-pages";
import {
  CONTRIBUTORS,
  contributorAcceptedEntryRole,
} from "@/data/contributors";
import { BEST_LISTS, ENTRIES } from "@/data/entries";
import { ecosystemPage } from "@/data/ecosystem-page";
import { platformCategoryPage, platformPage } from "@/data/platform-pages";
import { qualityPage } from "@/data/quality-page";
import {
  claudeToolingReport,
  mcpSecurityReport,
  mcpServersReport,
} from "@/data/report-pages";
import { search } from "@/data/search";
import { trendingPage } from "@/data/trending-page";
import { getAllTagGroups, tagIndexPage, tagPage } from "@/lib/tags";
import { rankTrending } from "@/lib/trending-rank-lib";
import { CATEGORIES, HARNESSES } from "@/types/registry";

const refs = (entries: Array<{ category: string; slug: string }>) =>
  entries.map(({ category, slug }) => `${category}/${slug}`);

describe("tag pages", () => {
  it("show the first 60 entries as cards and name all others", () => {
    const [largest] = getAllTagGroups();
    const page = tagPage(largest.slug)!;

    expect(page.total).toBe(largest.entries.length);
    expect(page.entries.length).toBe(60);
    expect(refs([...page.entries, ...page.others]).sort()).toEqual(
      refs(largest.entries).sort(),
    );
    expect(refs(page.entries).filter((ref) => !page.attribution[ref])).toEqual(
      [],
    );
  });

  it("keep the directory's own order", () => {
    const order = new Map(refs(search()).map((ref, index) => [ref, index]));
    const [largest] = getAllTagGroups();
    const page = tagPage(largest.slug)!;
    const places = refs([...page.entries, ...page.others]).map((ref) =>
      order.get(ref)!,
    );

    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("are in the index from two entries on", () => {
    const { tags } = tagIndexPage();
    expect(tags.length).toBeGreaterThan(100);
    expect(tags.every(({ count }) => count >= 2)).toBe(true);
    expect(tagPage(tags.at(-1)!.slug)!.total).toBe(tags.at(-1)!.count);
    expect(tagPage("no-entry-has-this-tag")).toBeUndefined();
  });
});

describe("platform pages", () => {
  it("shorten a long category and still count all of it", () => {
    const all = search({ platforms: ["claude-code"], categories: ["mcp"] });
    const page = platformCategoryPage("claude-code", "mcp")!;

    expect(page.total).toBe(all.length);
    expect(refs(page.entries)).toEqual(refs(all.slice(0, 60)));
    expect(page.itemList.numberOfItems).toBe(all.length);
    expect(page.itemList.itemListElement.length).toBe(60);
  });

  it("show at most six entries of each category", () => {
    const { entries } = platformPage("claude-code")!;
    const counts = new Map<string, number>();
    for (const { category } of entries)
      counts.set(category, (counts.get(category) ?? 0) + 1);

    expect(Math.max(...counts.values())).toBe(6);
  });

  it("do not exist for unknown names or an empty category", () => {
    expect(platformPage("toString")).toBeUndefined();
    expect(platformCategoryPage("claude-code", "nothing")).toBeUndefined();
    const empty = CATEGORIES.find(
      ({ id }) => !search({ platforms: ["raycast"], categories: [id] }).length,
    );
    if (empty)
      expect(platformCategoryPage("raycast", empty.id)).toBeUndefined();
  });
});

describe("best lists", () => {
  it("resolve every pick", () => {
    expect(bestIndexPage().lists.length).toBe(BEST_LISTS.length);
    for (const { slug, picks } of BEST_LISTS) {
      const page = bestListPage(slug)!;
      expect(refs(page.entries)).toEqual(picks.map(({ ref }) => ref));
    }
    expect(bestListPage("no-such-list")).toBeUndefined();
  });
});

describe("contributor pages", () => {
  it("keep the contributors in order and link 24 others from each page", () => {
    const slugs = CONTRIBUTORS.map(({ slug }) => slug);
    expect(contributorIndexPage().contributors.map(({ slug }) => slug)).toEqual(
      slugs,
    );

    for (const slug of [slugs[0], slugs[13], slugs[400], slugs.at(-1)!]) {
      const linked = contributorPage(slug)!.neighbours.map(
        (other) => other.slug,
      );
      expect(new Set(linked).size).toBe(24);
      expect(linked.includes(slug)).toBe(false);
    }
    expect(contributorPage("no-such-contributor")).toBeUndefined();
  });

  it("list what a contributor submitted, wrote or reviewed", () => {
    const [top] = CONTRIBUTORS;
    const page = contributorPage(top.slug)!;
    expect(refs(page.accepted)).toEqual(
      refs(ENTRIES.filter((entry) => contributorAcceptedEntryRole(top, entry))),
    );
    expect(page.contributorCount).toBe(CONTRIBUTORS.length);

    const reviewer = CONTRIBUTORS.find(({ reviewedCount }) => reviewedCount);
    if (!reviewer) return;
    const { reviewed } = contributorPage(reviewer.slug)!;
    expect(reviewed.length).toBe(reviewer.reviewedCount);
    expect(reviewed.every(({ role }) => role === "reviewed")).toBe(true);
  });
});

describe("the page of rising entries", () => {
  it("keeps the order of the ranking, with at most 15 of one category", () => {
    const { asOf, rows } = trendingPage();
    const ranked = refs(
      rankTrending(ENTRIES, ENTRIES, Date.parse(asOf)).map(
        ({ entry }) => entry,
      ),
    );
    const places = refs(rows).map((ref) => ranked.indexOf(ref));
    expect(places[0]).toBe(0);
    expect(places).toEqual([...places].sort((a, b) => a - b));

    const counts = new Map<string, number>();
    for (const { category } of rows)
      counts.set(category, (counts.get(category) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(15);
  });
});

describe("pages about the registry", () => {
  it("count every entry once per category and harness", () => {
    const { total, coverage, improvementQueue } = qualityPage();
    expect(total).toBe(ENTRIES.length);
    expect(coverage.reduce((sum, { count }) => sum + count, 0)).toBe(total);
    expect(improvementQueue.length).toBe(8);

    const ecosystem = ecosystemPage();
    expect(ecosystem.entryCount).toBe(ENTRIES.length);
    expect(ecosystem.coverage.map(({ id }) => id)).toEqual(
      HARNESSES.map(({ id }) => id),
    );
  });

  it("give the same totals in the reports", () => {
    const servers = ENTRIES.filter(({ category }) => category === "mcp").length;
    const tooling = claudeToolingReport();
    expect(tooling.total).toBe(ENTRIES.length);
    expect(tooling.recent.length).toBe(10);
    expect(mcpServersReport().total).toBe(servers);
    expect(mcpSecurityReport().total).toBe(servers);
    expect(mcpSecurityReport().model.total).toBe(servers);
  });
});
