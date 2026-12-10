import { describe, expect, it } from "vitest";

import {
  fromAshby,
  fromGreenhouse,
  fromLever,
  importedRef,
  isRelevant,
  listingSlug,
  planImport,
  roleKey,
  roleText,
  toListing,
  validateBoardsConfig,
} from "../scripts/lib/ats-jobs.mjs";
import { validateJobPublicExposure } from "../packages/registry/src/commercial-lib.js";

const checkedAt = "2026-12-10T08:00:00.000Z";
const acme = {
  slug: "acme",
  name: "Acme",
  url: "https://acme.example",
  provider: "ashby",
  board: "acme",
};

const roleBody = [
  "About Acme",
  "Acme is the leading platform for widgets, trusted by the biggest brands in the world.",
  "About the role",
  "You will build the agent runtime that runs customer workflows in production, from tool calling to evaluation.",
  "You will work with researchers and customers to ship MCP integrations that hold up under real traffic.",
  "What you'll bring",
  "- Five years building distributed systems in TypeScript or Python.",
  "- Experience operating LLM-backed services with evals and on-call ownership.",
].join("\n");

function ashbyJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "8f1c2d3e-0000-4000-8000-00000000abcd",
    title: "Software Engineer,  Agents",
    location: "San Francisco",
    secondaryLocations: [{ location: "Remote (US)" }],
    employmentType: "FullTime",
    publishedAt: "2026-12-01T10:00:00.000Z",
    jobUrl: "https://careers.acme.example/jobs/8f1c",
    applyUrl: "https://careers.acme.example/jobs/8f1c/application",
    descriptionPlain: roleBody,
    isListed: true,
    compensation: { scrapeableCompensationSalarySummary: "$180K - $240K" },
    ...overrides,
  };
}

describe("board parsers", () => {
  it("normalizes an Ashby posting", () => {
    const posting = fromAshby(ashbyJob());
    expect(posting).toMatchObject({
      title: "Software Engineer, Agents",
      location: "San Francisco / Remote (US)",
      isRemote: true,
      employmentType: "Full-time",
      compensation: "$180K - $240K",
      applyUrl: "https://careers.acme.example/jobs/8f1c/application",
    });
    expect(fromAshby(ashbyJob({ isListed: false }))).toBeNull();
  });

  it("decodes Greenhouse's escaped HTML and pay range", () => {
    const posting = fromGreenhouse({
      id: 4242,
      title: "Forward Deployed Engineer",
      location: { name: "London, UK" },
      first_published: "2026-11-20T00:00:00Z",
      absolute_url: "https://job-boards.greenhouse.io/acme/jobs/4242",
      content:
        "&lt;h2&gt;About the role&lt;/h2&gt;&lt;p&gt;Build with Claude &amp;amp; MCP.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Ship&lt;/li&gt;&lt;/ul&gt;",
      pay_input_ranges: [
        { min_cents: 15000000, max_cents: 20000000, currency_type: "USD" },
      ],
    });
    expect(posting.text).toBe(
      "About the role\nBuild with Claude & MCP.\n• Ship",
    );
    expect(posting.compensation).toBe("$150,000–$200,000");
    expect(posting.isRemote).toBe(false);
  });

  it("joins Lever lists into the description", () => {
    const posting = fromLever({
      id: "abc-123",
      text: "Developer Relations Engineer",
      categories: { location: "Remote", commitment: "Full-time" },
      createdAt: Date.parse("2026-11-01T00:00:00Z"),
      hostedUrl: "https://jobs.lever.co/acme/abc-123",
      applyUrl: "https://jobs.lever.co/acme/abc-123/apply",
      descriptionPlain: "Help developers succeed.",
      lists: [
        {
          text: "You will",
          content: "<li>Write guides</li><li>Ship samples</li>",
        },
      ],
      salaryRange: {
        min: 120000,
        max: 160000,
        currency: "USD",
        interval: "per-year-salary",
      },
    });
    expect(posting.text).toContain("You will\n• Write guides\n• Ship samples");
    expect(posting.compensation).toBe("$120,000–$160,000 per year salary");
    expect(posting.postedAt).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("relevance", () => {
  it("keeps Claude, MCP and agent roles and drops excluded families", () => {
    expect(isRelevant({ title: "Staff Engineer, Agent Platform" }, acme)).toBe(
      true,
    );
    expect(isRelevant({ title: "Claude Code Security Engineer" }, acme)).toBe(
      true,
    );
    expect(isRelevant({ title: "Senior Backend Engineer" }, acme)).toBe(false);
    expect(isRelevant({ title: "Agent Recruiter" }, acme)).toBe(false);
    expect(
      isRelevant({ title: "Executive Assistant, Agent Development" }, acme),
    ).toBe(false);
    expect(
      isRelevant(
        { title: "Product Marketing, Claude" },
        { ...acme, include: "claude", exclude: "marketing" },
      ),
    ).toBe(false);
  });

  it("treats location variants as one role", () => {
    expect(roleKey("[Seoul] Applied AI Architect")).toBe(
      roleKey("Applied AI Architect (UK)"),
    );
    expect(roleKey("Forward Deployed Engineer - US")).toBe(
      roleKey("Forward  Deployed Engineer"),
    );
  });
});

describe("listing mapping", () => {
  it("summarizes the role, not the company boilerplate", () => {
    expect(roleText(roleBody, "Acme")).toMatch(
      /^You will build the agent runtime/,
    );
    const result = toListing(fromAshby(ashbyJob())!, acme, checkedAt);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing.summary).toMatch(/^You will build the agent runtime/);
    expect(result.listing.summary).not.toContain("leading platform");
    expect(result.listing).toMatchObject({
      slug: "acme-software-engineer-agents-0000abcd",
      tier: "free",
      source: "curated",
      sourceKind: "official_ats",
      sourceUrl: "https://careers.acme.example/jobs/8f1c",
      sourceCheckedAt: checkedAt,
      isRemote: true,
    });
    expect(importedRef(result.listing.curationNote)).toEqual({
      provider: "ashby",
      board: "acme",
      externalId: "8f1c2d3e-0000-4000-8000-00000000abcd",
    });
  });

  it("produces listings that pass the public exposure gate", () => {
    const result = toListing(fromAshby(ashbyJob())!, acme, checkedAt);
    if (!result.ok) throw new Error(result.reasons.join(", "));
    const report = validateJobPublicExposure(result.listing);
    expect(report.ok, JSON.stringify(report)).toBe(true);
  });

  it("skips thin or insecure postings instead of padding them", () => {
    const thin = toListing(
      fromAshby(ashbyJob({ descriptionPlain: "Join us." }))!,
      acme,
      checkedAt,
    );
    expect(thin).toMatchObject({ ok: false });
    const insecure = toListing(
      fromAshby(ashbyJob({ jobUrl: "http://jobs.example/1", applyUrl: "" }))!,
      acme,
      checkedAt,
    );
    expect(insecure.ok).toBe(false);
    if (!insecure.ok)
      expect(insecure.reasons).toContain("posting url is not https");
  });

  it("builds stable, bounded slugs", () => {
    expect(listingSlug(acme, "Ingénieur IA — Agents", "1234567890")).toBe(
      "acme-ingenieur-ia-agents-34567890",
    );
  });
});

describe("planImport", () => {
  const posting = (
    id: string,
    title: string,
    postedAt = "2026-12-01T00:00:00.000Z",
  ) => fromAshby(ashbyJob({ id, title, publishedAt: postedAt }))!;
  const imported = (
    slug: string,
    externalId: string,
    status = "active",
    board = "acme",
  ) => ({
    slug,
    status,
    curationNote: `imported:ashby:${board}:${externalId} — from Acme's Ashby job board`,
  });

  it("publishes new roles newest first within the company cap", () => {
    const plan = planImport({
      boards: [
        {
          company: { ...acme, cap: 2 },
          postings: [
            posting("a1", "Agent Engineer", "2026-11-01T00:00:00.000Z"),
            posting("a2", "MCP Engineer", "2026-12-05T00:00:00.000Z"),
            posting("a3", "LLM Evals Engineer", "2026-12-03T00:00:00.000Z"),
            posting("a4", "Office Manager"),
          ],
        },
      ],
      existing: [],
      checkedAt,
    });
    expect(plan.publish.map((job) => job.title)).toEqual([
      "MCP Engineer",
      "LLM Evals Engineer",
    ]);
  });

  it("never republishes a slug D1 already has, whatever its status", () => {
    const fresh = toListing(posting("a1", "Agent Engineer"), acme, checkedAt);
    if (!fresh.ok) throw new Error("fixture");
    const plan = planImport({
      boards: [{ company: acme, postings: [posting("a1", "Agent Engineer")] }],
      existing: [{ ...imported(fresh.listing.slug, "a1"), status: "closed" }],
      checkedAt,
    });
    expect(plan.publish).toEqual([]);
  });

  it("closes, revalidates and reactivates imported roles from a board that loaded", () => {
    const plan = planImport({
      boards: [
        {
          company: acme,
          postings: [
            posting("keep", "Agent Engineer"),
            posting("back", "MCP Engineer"),
          ],
        },
      ],
      existing: [
        imported("acme-gone", "gone"),
        imported("acme-keep", "keep"),
        imported("acme-back", "back", "stale_pending_review"),
        {
          slug: "hand-curated",
          status: "active",
          curationNote: "Reviewed by hand",
        },
      ],
      checkedAt,
    });
    expect(plan.close).toEqual(["acme-gone"]);
    expect(plan.revalidate).toEqual(["acme-keep"]);
    expect(plan.reactivate).toEqual(["acme-back"]);
  });

  it("changes nothing for a board that failed to load", () => {
    const plan = planImport({
      boards: [{ company: acme, postings: [], error: "HTTP 503" }],
      existing: [imported("acme-keep", "keep")],
      checkedAt,
    });
    expect(plan).toMatchObject({
      publish: [],
      close: [],
      revalidate: [],
      retired: [],
    });
  });

  it("closes roles of a company removed from the list", () => {
    const plan = planImport({
      boards: [{ company: acme, postings: [] }],
      existing: [imported("other-role", "x1", "active", "other")],
      checkedAt,
    });
    expect(plan.retired).toEqual(["other-role"]);
  });

  it("respects the total cap across companies", () => {
    const plan = planImport({
      boards: [
        {
          company: acme,
          postings: [
            posting("a1", "Agent Engineer"),
            posting("a2", "MCP Engineer"),
          ],
        },
      ],
      existing: [{ slug: "x", status: "active", curationNote: "" }],
      checkedAt,
      totalCap: 2,
    });
    expect(plan.publish).toHaveLength(1);
  });
});

describe("job-boards.json", () => {
  it("is valid", async () => {
    const config = (
      await import("../scripts/data/job-boards.json", {
        with: { type: "json" },
      })
    ).default;
    expect(validateBoardsConfig(config)).toEqual([]);
  });

  it("refuses bad entries", () => {
    expect(
      validateBoardsConfig({
        companies: [
          {
            slug: "Bad Slug",
            name: "X",
            url: "http://x",
            provider: "workday",
            board: "",
            include: "(",
          },
        ],
      }),
    ).toEqual([
      "Bad Slug: slug must be kebab-case",
      "Bad Slug: unknown provider",
      "Bad Slug: board is required",
      "Bad Slug: url must be https",
      "Bad Slug: include is not a valid pattern",
    ]);
  });
});
