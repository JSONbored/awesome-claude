import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { approveBrief, getBriefByNumber } from "@/lib/brief-issues.server";
import { buildBriefStory } from "@/lib/brief-story-lib";
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { JOB_PUBLIC_PAYMENT_GATE_SQL } from "@/lib/commercial-placement-sql";
import { queryActiveJobs } from "@/lib/jobs";
import {
  SPONSOR_QUERY,
  SPONSOR_SPOTS,
  loadSponsors,
  parseSponsorSnapshot,
  parseSponsorSnapshots,
  selectSponsors,
  SPONSOR_PINNED_LIMIT,
  sponsorEntryRefs,
  sponsorOfEntry,
  type SponsorRow,
} from "@/lib/sponsor-lib";
import { POST } from "@/routes/api/listing-leads";
import { sponsorBookingSql } from "../scripts/lib/sponsor-booking.mjs";
import { sqliteSiteDb } from "./helpers/sqlite-site-db";

const sendEmail = vi.hoisted(() => vi.fn());
const sendDiscord = vi.hoisted(() => vi.fn());

vi.mock("@/lib/newsletter-send.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/newsletter-send.server")>()),
  submitResendEmail: sendEmail,
}));
vi.mock("@/lib/notify.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify.server")>()),
  sendDiscordMessage: sendDiscord,
}));

const startsAt = "2026-12-10T00:00:00.000Z";
const expiresAt = "2027-01-09T00:00:00.000Z";

let db: DatabaseSync;

function applyMigrations(migrations: string[]) {
  for (const migration of migrations) {
    db.exec(
      readFileSync(
        new URL(`../apps/web/migrations/${migration}`, import.meta.url),
        "utf8",
      ),
    );
  }
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  applyMigrations([
    "0003_commercial_leads.sql",
    "0011_sponsor_creative.sql",
    "0013_listing_lead_delivery_receipts.sql",
    "0015_mcp_sponsor_booking_windows.sql",
    "0016_commercial_receipt_identity.sql",
    "0017_sponsor_bookings.sql",
  ]);
  sendEmail.mockReset().mockResolvedValue({ accepted: false });
  sendDiscord
    .mockReset()
    .mockResolvedValue({ accepted: true, messageId: "discord-message" });
});

afterEach(() => db.close());

function insertSponsor(
  target: string,
  options: {
    url?: string;
    provider?: string;
    receipt?: string | null;
    starts?: string;
    expires?: string;
    entries?: string;
    logo?: string;
  } = {},
) {
  const {
    url = "https://example.com/product",
    provider = "manual",
    receipt = `example-invoice:${target}`,
    starts = startsAt,
    expires = expiresAt,
    entries = null,
    logo = null,
  } = options;
  db.prepare(
    `INSERT INTO commercial_placements
     (target_kind, target_key, tier, status, disclosure, starts_at, expires_at,
      campaign_slug, sponsor_name, sponsor_description, sponsor_url, checkout_provider, checkout_ref,
      sponsor_entries, sponsor_logo)
     VALUES ('entry', ?, 'sponsored', 'active', 'sponsored', ?, ?, ?, 'Example', 'Developer tool', ?, ?, ?, ?, ?)`,
  ).run(
    target,
    starts,
    expires,
    "example-launch",
    url,
    provider,
    receipt,
    entries,
    logo,
  );
}

function activeSponsors(at: string) {
  const rows = db.prepare(SPONSOR_QUERY).all({ "?1": at }) as SponsorRow[];
  return selectSponsors(rows, Date.parse(at));
}

function activeSponsor(at: string) {
  return activeSponsors(at)[0] ?? null;
}

describe("paid placement visibility", () => {
  it("does not display active sponsorship before a settlement reference is recorded", () => {
    insertSponsor("mcp:example", { receipt: null });
    expect(activeSponsor(startsAt)).toBeNull();
    db.prepare("UPDATE commercial_placements SET checkout_ref = ?").run(
      "settled-invoice",
    );
    expect(activeSponsor(startsAt)?.campaign).toBe("example-launch");
  });

  it("keeps a featured job hidden without a current receipt for that listing and tier", () => {
    db.exec(`CREATE TABLE jobs_listings (slug TEXT PRIMARY KEY, tier TEXT NOT NULL);
      INSERT INTO jobs_listings (slug, tier) VALUES ('featured-role', 'featured'), ('community-role', 'free');`);
    const publicJobs = () =>
      db
        .prepare(
          `SELECT slug FROM jobs_listings WHERE ${JOB_PUBLIC_PAYMENT_GATE_SQL} ORDER BY slug`,
        )
        .all()
        .map((row) => row.slug);

    expect(publicJobs()).toEqual(["community-role"]);
    db.exec(`INSERT INTO commercial_placements
      (target_kind, target_key, tier, status, disclosure, starts_at, expires_at, checkout_provider)
      VALUES ('job', 'featured-role', 'featured', 'active', 'sponsored', datetime('now', '-1 day'),
        datetime('now', '+1 day'), 'manual');`);
    expect(publicJobs()).toEqual(["community-role"]);
    db.prepare("UPDATE commercial_placements SET checkout_ref = ?").run(
      "paid-invoice",
    );
    expect(publicJobs()).toEqual(["community-role", "featured-role"]);
    db.prepare(
      "UPDATE commercial_placements SET expires_at = datetime('now', '-1 second')",
    ).run();
    expect(publicJobs()).toEqual(["community-role"]);
  });

  it("uses the earlier of the settled placement end and the employer closing date", async () => {
    applyMigrations([
      "0002_jobs.sql",
      "0006_jobs_curation_and_claims.sql",
      "0007_jobs_admin_indexes.sql",
      "0008_jobs_compensation_metadata.sql",
    ]);
    const expiresIn = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString();
    const roleEnd = expiresIn(45);
    const placementEnd = expiresIn(30);
    db.prepare(
      `INSERT INTO jobs_listings (
      slug, title, company_name, summary, description_md, apply_url, source_url,
      source_checked_at, employment_type, compensation_summary, responsibilities_json,
      requirements_json, benefits_json, posted_at, expires_at, status, tier
    ) VALUES (
      'featured-role', 'Agent Infrastructure Engineer', 'Example Co',
      'Build Claude-native developer workflows for teams shipping production AI systems across their application and integration platforms.',
      'Design and operate production developer workflows built around Claude and the Model Context Protocol. Partner with product teams to design connectors, verify that integrations work across supported platforms, document security and privacy decisions, and own the reliability of the release after it goes live.',
      'https://example.com/role', 'https://example.com/role', CURRENT_TIMESTAMP,
      'Full-time', '$150k–$190k',
      '["Build connectors","Test client support","Maintain production releases"]',
      '["Backend development","Technical writing","LLM experience"]',
      '["Remote work","Health coverage"]', date('now'), ?, 'active', 'featured'
    )`,
    ).run(roleEnd);
    db.prepare(
      `INSERT INTO commercial_placements
      (target_kind,target_key,tier,status,checkout_provider,checkout_ref,starts_at,expires_at)
      VALUES ('job','featured-role','featured','active','manual','paid-invoice',
        datetime('now','-1 day'),?)`,
    ).run(placementEnd);

    expect(await queryActiveJobs(sqliteSiteDb(db))).toMatchObject([
      { slug: "featured-role", expiresAt: placementEnd },
    ]);
    const earlierEmployerEnd = expiresIn(15);
    db.prepare("UPDATE jobs_listings SET expires_at = ?").run(
      earlierEmployerEnd,
    );
    expect(await queryActiveJobs(sqliteSiteDb(db))).toMatchObject([
      { slug: "featured-role", expiresAt: earlierEmployerEnd },
    ]);
    db.prepare(
      "UPDATE commercial_placements SET expires_at = datetime('now','-1 second')",
    ).run();
    expect(await queryActiveJobs(sqliteSiteDb(db))).toEqual([]);
  });
});

describe("commercial settlement identity", () => {
  it("reserves a receipt even after the original placement is archived", () => {
    insertSponsor("mcp:example", {
      provider: "Stripe",
      receipt: " in_Example ",
    });
    db.prepare("UPDATE commercial_placements SET status = 'archived'").run();

    expect(() =>
      insertSponsor("mcp:other", {
        provider: " stripe ",
        receipt: "in_Example",
        starts: expiresAt,
        expires: "2027-02-08T00:00:00Z",
      }),
    ).toThrow(/UNIQUE.*receipt_identity/);
    expect(
      db.prepare("SELECT count(*) AS count FROM commercial_placements").get()
        ?.count,
    ).toBe(1);
    expect(activeSponsor(expiresAt)).toBeNull();
  });

  it("rejects assigning a previously used receipt to a ready job placement", () => {
    insertSponsor("mcp:example", { receipt: "paid-order" });
    db.exec(`
      INSERT INTO commercial_placements
        (target_kind, target_key, tier, status, checkout_provider)
      VALUES ('job', 'ready-job', 'featured', 'approved', 'manual');
    `);
    const settle = db.prepare(`
      UPDATE commercial_placements
      SET checkout_ref = ?, status = 'active' WHERE target_key = 'ready-job'
    `);

    expect(() => settle.run("paid-order")).toThrow(/UNIQUE.*receipt_identity/);
    expect(
      db
        .prepare(
          "SELECT status, checkout_ref FROM commercial_placements WHERE target_key = 'ready-job'",
        )
        .get(),
    ).toEqual({ status: "approved", checkout_ref: null });
    expect(settle.run("different-order").changes).toBe(1);
  });
});

describe("sponsor window", () => {
  it("only exposes a placement during its paid window", () => {
    insertSponsor("mcp:example");
    expect(activeSponsor("2026-12-09T23:59:59.999Z")).toBeNull();
    expect(activeSponsor(startsAt)).toMatchObject({
      target: "mcp:example",
      entries: ["mcp:example"],
      campaign: "example-launch",
      expiresAt,
      href: "https://example.com/product?utm_source=heyclaude&utm_medium=sponsorship&utm_campaign=example-launch",
    });
    expect(activeSponsor(expiresAt)).toBeNull();
    db.prepare(
      "UPDATE commercial_placements SET status = 'archived' WHERE target_key = ?",
    ).run("mcp:example");
    expect(activeSponsor(startsAt)).toBeNull();
  });

  it("accepts a sponsor with no listing, or with listings in several categories", () => {
    insertSponsor("sponsor:plain");
    insertSponsor("sponsor:example", {
      entries: '["mcp:example","skills:example","guides:example-guide"]',
      logo: "/sponsors/example.svg",
    });
    const [plain, linked] = activeSponsors(startsAt);
    expect(plain).toMatchObject({ target: "sponsor:plain", entries: [] });
    expect(plain).not.toHaveProperty("logo");
    expect(linked).toMatchObject({
      target: "sponsor:example",
      entries: ["mcp:example", "skills:example", "guides:example-guide"],
      logo: "/sponsors/example.svg",
    });
    const sponsors = activeSponsors(startsAt);
    expect(sponsorOfEntry(sponsors, "skills", "example")?.target).toBe(
      "sponsor:example",
    );
    expect(sponsorOfEntry(sponsors, "skills", "other")).toBeNull();
  });

  it("pins sponsors' own listings in turn, within one category and one row", () => {
    const creative = (campaign: string, entries: string[]) => ({
      target: `sponsor:${campaign}`,
      entries,
      campaign,
      name: campaign,
      description: "Developer tool",
      href: "https://example.com",
    });
    const first = creative("first", [
      "mcp:a",
      "skills:kept-out",
      "mcp:b",
      "mcp:c",
    ]);
    const second = creative("second", ["mcp:a", "mcp:d"]);

    // Booking order decides who goes first; each sponsor then takes one turn.
    expect(sponsorEntryRefs([first, second], "mcp")).toEqual([
      { ref: "mcp/a", campaign: "first" },
      { ref: "mcp/b", campaign: "first" },
      { ref: "mcp/d", campaign: "second" },
    ]);
    expect(SPONSOR_PINNED_LIMIT).toBe(3);
    // A listing two sponsors both name is pinned once, for the earlier booking.
    expect(sponsorEntryRefs([second, first], "mcp", 2)).toEqual([
      { ref: "mcp/a", campaign: "second" },
      { ref: "mcp/d", campaign: "second" },
    ]);
    expect(sponsorEntryRefs([first, second], "skills")).toEqual([
      { ref: "skills/kept-out", campaign: "first" },
    ]);
    expect(sponsorEntryRefs([first, second], "hooks")).toEqual([]);
    expect(sponsorEntryRefs([], "mcp")).toEqual([]);
  });

  it("records a checked booking that the site then shows", () => {
    const booking = {
      sponsor: "example",
      campaign: "example-2026-12",
      name: "Example's Tool",
      description: "Developer tool",
      url: "https://example.com/product",
      entries: ["mcp:example", "skills:example"],
      logo: "/sponsors/example.svg",
      startsAt: "2026-12-10T00:00:00Z",
      expiresAt: "2027-01-09T00:00:00Z",
      provider: "manual",
      receipt: "invoice-1",
    };
    const repo = { hasEntry: () => true, hasLogo: () => true };
    db.exec(sponsorBookingSql(booking, repo));
    expect(activeSponsors(startsAt)).toMatchObject([
      {
        target: "sponsor:example",
        entries: ["mcp:example", "skills:example"],
        campaign: "example-2026-12",
        name: "Example's Tool",
        logo: "/sponsors/example.svg",
        expiresAt,
      },
    ]);

    for (const [change, message] of [
      [{ url: "https://example.com/?ref=partner" }, "referral"],
      [{ url: "http://example.com/" }, "HTTPS"],
      [{ entries: ["sponsor:example"] }, "published entry"],
      [{ entries: ["mcp:example", "mcp:example"] }, "repeat"],
      [{ startsAt: "2026-12-10" }, "time zone"],
      [{ expiresAt: "2026-12-10T00:00:00Z" }, "after startsAt"],
      [{ receipt: "" }, "receipt"],
      [{ sponsor: "Example Co" }, "slugs"],
    ] as const) {
      expect(() => sponsorBookingSql({ ...booking, ...change }, repo)).toThrow(
        message,
      );
    }
    expect(() =>
      sponsorBookingSql(booking, {
        hasEntry: () => false,
        hasLogo: () => true,
      }),
    ).toThrow("published entry");
    expect(() =>
      sponsorBookingSql(booking, {
        hasEntry: () => true,
        hasLogo: () => false,
      }),
    ).toThrow("logo");
  });

  it("hides a booking whose entry list or logo is not in the expected form", () => {
    insertSponsor("sponsor:one", { entries: '["Not A Key"]' });
    insertSponsor("sponsor:two", { entries: '["sponsor:nested"]' });
    insertSponsor("sponsor:three", { logo: "https://example.com/logo.svg" });
    expect(activeSponsors(startsAt)).toEqual([]);
    expect(() =>
      insertSponsor("sponsor:four", { entries: '{"mcp":"example"}' }),
    ).toThrow("Invalid sponsor booking");
    expect(() => insertSponsor("sponsor:five", { entries: "mcp:x" })).toThrow(
      "Invalid sponsor booking",
    );
  });

  it("hides invalid destinations", () => {
    insertSponsor("mcp:example", { url: "https://user@example.com/product" });
    expect(activeSponsor(startsAt)).toBeNull();
  });

  it.each([
    "/product?ref=partner",
    "/product?utm_source=site&AFFILIATE_ID=vendor",
    "/product?%72eferral_code=vendor",
    "/product?affid=vendor",
    "/referral/example",
    "/affiliate/example",
  ])(
    "excludes referral destinations from cards and Brief snapshots: %s",
    (path) => {
      const url = "https://example.com" + path;
      insertSponsor("mcp:example", { url });
      expect(activeSponsor(startsAt)).toBeNull();
      expect(
        parseSponsorSnapshot({
          target: "mcp:example",
          campaign: "example-launch",
          name: "Example",
          description: "Developer tool",
          href: url,
        }),
      ).toBeNull();
    },
  );

  it("preserves direct product links and sponsorship measurement", () => {
    insertSponsor("mcp:example", {
      url: "https://example.com/product?lang=en&utm_source=site",
    });
    const sponsor = activeSponsor(startsAt);
    const href = new URL(sponsor!.href);
    expect(href.searchParams.get("lang")).toBe("en");
    expect(href.searchParams.get("utm_source")).toBe("heyclaude");
    expect(parseSponsorSnapshot(sponsor)?.href).toBe(href.href);
  });

  it("holds no more sponsors than there are spots and frees a spot at expiry", () => {
    for (let spot = 1; spot <= SPONSOR_SPOTS; spot += 1) {
      insertSponsor(`sponsor:spot-${spot}`);
    }
    expect(activeSponsors(startsAt)).toHaveLength(SPONSOR_SPOTS);
    expect(() => insertSponsor("sponsor:extra")).toThrow(
      "no open spot in that window",
    );
    // A window that only touches a full period at one end is still refused.
    expect(() =>
      insertSponsor("sponsor:extra", {
        starts: "2026-12-01T00:00:00Z",
        expires: "2026-12-10T00:00:01Z",
      }),
    ).toThrow("no open spot in that window");
    insertSponsor("sponsor:extra", {
      starts: "2027-01-08T19:00:00-05:00",
      expires: "2027-02-08T00:00:00Z",
      url: "https://example.com/next",
    });
    expect(activeSponsor(expiresAt)?.href).toContain("/next?");
  });

  it("lets one sponsor hold a current booking and a queued renewal", () => {
    insertSponsor("sponsor:example", { receipt: "invoice-1" });
    insertSponsor("sponsor:example", {
      receipt: "invoice-2",
      starts: expiresAt,
      expires: "2027-02-08T00:00:00Z",
    });
    expect(activeSponsors(startsAt)).toHaveLength(1);
    expect(activeSponsors(expiresAt)).toHaveLength(1);

    const job = db.prepare(`INSERT INTO commercial_placements
      (target_kind, target_key, tier, status) VALUES ('job', 'role', 'featured', 'active')`);
    job.run();
    expect(() => job.run()).toThrow(/UNIQUE/);
  });

  it("checks settlement and window updates while leaving earlier bookings active", () => {
    for (let spot = 1; spot <= SPONSOR_SPOTS; spot += 1) {
      insertSponsor(`sponsor:spot-${spot}`);
    }
    insertSponsor("sponsor:other", { receipt: null });
    const settle = db.prepare(
      "UPDATE commercial_placements SET checkout_ref = 'paid' WHERE target_key = 'sponsor:other'",
    );
    expect(() => settle.run()).toThrow("no open spot in that window");
    expect(activeSponsors(startsAt)).toHaveLength(SPONSOR_SPOTS);
    db.prepare(
      "UPDATE commercial_placements SET status = 'archived' WHERE target_key = 'sponsor:spot-1'",
    ).run();
    expect(settle.run().changes).toBe(1);
    expect(() =>
      db
        .prepare(
          "UPDATE commercial_placements SET expires_at = starts_at WHERE target_key = 'sponsor:other'",
        )
        .run(),
    ).toThrow("Invalid sponsor booking");
    expect(activeSponsors(startsAt)).toHaveLength(SPONSOR_SPOTS);
  });

  it("rejects an active paid booking with an invalid date", () => {
    expect(() => insertSponsor("mcp:example", { starts: "unknown" })).toThrow(
      "Invalid sponsor booking",
    );
  });
});

async function submitLead(websiteUrl: string) {
  const request = new Request("https://heyclau.de/api/listing-leads", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://heyclau.de",
      "cf-connecting-ip": "198.51.100.100",
    },
    body: JSON.stringify({
      kind: "tool",
      tierInterest: "sponsored",
      contactName: "Example Contact",
      contactEmail: "lead@example.com",
      companyName: "Example",
      listingTitle: "Example campaign",
      websiteUrl,
    }),
  });
  return runWithCloudflareRuntime(
    request,
    {
      SITE_DB: sqliteSiteDb(db),
      RESEND_API_KEY: "test",
      DISCORD_WEBHOOK_URL: "https://example.com/hook",
    },
    null,
    () => POST(request),
  );
}

describe("commercial lead retries", () => {
  it("stores and notifies once for identical concurrent submissions despite email failure", async () => {
    const responses = await Promise.all([
      submitLead("https://example.com/"),
      submitLead("https://example.com/"),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM listing_leads").get()?.count,
    ).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "HeyClaude <newsletter@mail.heyclau.de>",
        idempotencyKey: "heyclaude/listing-lead/1",
      }),
    );
    expect(sendDiscord).toHaveBeenCalledTimes(1);
    expect(sendDiscord.mock.calls[0]?.[1]).not.toContain("lead@example.com");
    expect(
      db
        .prepare(
          "SELECT channel, state, provider_message_id FROM listing_lead_delivery_receipts ORDER BY channel",
        )
        .all(),
    ).toEqual([
      {
        channel: "discord",
        state: "accepted",
        provider_message_id: "discord-message",
      },
      { channel: "email", state: "failed", provider_message_id: null },
    ]);

    expect((await submitLead("https://example.com/other")).status).toBe(200);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM listing_leads").get()?.count,
    ).toBe(2);

    db.exec(
      "UPDATE listing_leads SET created_at = datetime('now', '-6 minutes')",
    );
    expect((await submitLead("https://example.com/")).status).toBe(200);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM listing_leads").get()?.count,
    ).toBe(3);
  });
});

function withSiteDb<T>(callback: () => Promise<T>): Promise<T> {
  return runWithCloudflareRuntime(
    new Request("https://heyclau.de/__test"),
    { SITE_DB: sqliteSiteDb(db) },
    null,
    callback,
  );
}

describe("placement slots", () => {
  const nextBooking = {
    starts: expiresAt,
    expires: "2027-02-08T00:00:00Z",
    url: "https://example.com/next",
  };

  it("selects the bookings whose window covers the requested time", async () => {
    insertSponsor("mcp:example");
    insertSponsor("mcp:other", nextBooking);
    const site = sqliteSiteDb(db);
    expect(await loadSponsors(site, new Date("2026-12-09T00:00:00Z"))).toEqual(
      [],
    );
    expect(
      await loadSponsors(site, new Date("2026-12-20T16:00:00Z")),
    ).toMatchObject([
      { target: "mcp:example", href: expect.stringContaining("/product?") },
    ]);
    expect(await loadSponsors(site, new Date(expiresAt))).toMatchObject([
      { target: "mcp:other", href: expect.stringContaining("/next?") },
    ]);
    expect(await loadSponsors(site, new Date("2027-02-08T00:00:00Z"))).toEqual(
      [],
    );
  });

  it("reads no bookings from a database the booking migration has not reached", async () => {
    db = new DatabaseSync(":memory:");
    applyMigrations([
      "0003_commercial_leads.sql",
      "0011_sponsor_creative.sql",
      "0013_listing_lead_delivery_receipts.sql",
      "0015_mcp_sponsor_booking_windows.sql",
      "0016_commercial_receipt_identity.sql",
    ]);
    // A deploy may land before migration 0017; the site then shows nothing.
    expect(await loadSponsors(sqliteSiteDb(db), new Date(startsAt))).toEqual(
      [],
    );
    // Any other failure still surfaces.
    db.exec("DROP TABLE commercial_placements");
    await expect(
      loadSponsors(sqliteSiteDb(db), new Date(startsAt)),
    ).rejects.toThrow(/no such table/);
  });

  it("drops expired rows and never returns more sponsors than there are spots", () => {
    const row: SponsorRow = {
      target_key: "sponsor:example",
      campaign_slug: "example-launch",
      sponsor_name: "Example",
      sponsor_description: "Developer tool",
      sponsor_url: "https://example.com/product",
      sponsor_entries: null,
      sponsor_logo: null,
      starts_at: startsAt,
      expires_at: expiresAt,
    };
    expect(selectSponsors([row], Date.parse(expiresAt))).toEqual([]);
    expect(
      selectSponsors(
        [row, { ...row, expires_at: startsAt }, { ...row, target_key: "x" }],
        Date.parse(startsAt),
      ).map((sponsor) => sponsor.target),
    ).toEqual(["sponsor:example"]);
    expect(
      selectSponsors(Array(SPONSOR_SPOTS + 2).fill(row), Date.parse(startsAt)),
    ).toHaveLength(SPONSOR_SPOTS);
  });

  it("stores the send slot's sponsor with an approved issue and keeps it after expiry", async () => {
    applyMigrations(["0010_brief_issues.sql"]);
    insertSponsor("mcp:example");
    const insertDraft = db.prepare(
      `INSERT INTO brief_issues (number, slug, period_through, payload, status, generated_at)
       VALUES (?, ?, ?, '{"sections":{}}', 'draft', '2026-12-18T00:00:00Z')`,
    );
    insertDraft.run(40, "weekly-brief-2026-12-18", "2026-12-18");
    insertDraft.run(41, "weekly-brief-2027-02-12", "2027-02-12");

    await withSiteDb(async () => {
      expect(await approveBrief(40, "2026-12-20T16:00:00.000Z", "")).toBe(true);
      expect(await approveBrief(41, "2027-02-14T16:00:00.000Z", "")).toBe(true);
    });
    db.prepare("UPDATE commercial_placements SET status = 'expired'").run();
    expect(activeSponsor(startsAt)).toBeNull();

    const archived = await withSiteDb(() => getBriefByNumber(40));
    expect(buildBriefStory(archived?.payload).sponsors).toEqual([
      {
        target: "mcp:example",
        entries: ["mcp:example"],
        campaign: "example-launch",
        name: "Example",
        description: "Developer tool",
        href: "https://example.com/product?utm_source=heyclaude&utm_medium=sponsorship&utm_campaign=example-launch",
      },
    ]);
    const unbooked = await withSiteDb(() => getBriefByNumber(41));
    expect(unbooked?.payload.sponsors).toEqual([]);
    expect(buildBriefStory(unbooked?.payload).sponsors).toEqual([]);
  });

  it("rejects stored snapshots that are not a safe labelled link", () => {
    const snapshot = {
      target: "mcp:example",
      campaign: "example-launch",
      name: "Example",
      description: "Developer tool",
      href: "https://example.com/product",
    };
    const stored = { ...snapshot, entries: ["mcp:example"] };
    expect(parseSponsorSnapshot(snapshot)).toEqual(stored);
    // An issue approved before several sponsors could run stored one snapshot.
    expect(parseSponsorSnapshots(undefined, snapshot)).toEqual([stored]);
    expect(parseSponsorSnapshots([snapshot, null, snapshot])).toEqual([
      stored,
      stored,
    ]);
    expect(
      parseSponsorSnapshot({
        ...snapshot,
        target: "sponsor:example",
        entries: ["tools:example"],
      })?.entries,
    ).toEqual(["tools:example"]);
    expect(
      parseSponsorSnapshot({ ...snapshot, href: "http://example.com/" }),
    ).toBeNull();
    expect(
      parseSponsorSnapshot({ ...snapshot, href: "javascript:alert(1)" }),
    ).toBeNull();
    expect(
      parseSponsorSnapshot({ ...snapshot, target: "Not A Key" }),
    ).toBeNull();
    expect(
      parseSponsorSnapshot({ ...snapshot, entries: ["Not A Key"] }),
    ).toBeNull();
    expect(parseSponsorSnapshot({ ...snapshot, name: " " })).toBeNull();
    expect(parseSponsorSnapshot(null)).toBeNull();
  });
});
