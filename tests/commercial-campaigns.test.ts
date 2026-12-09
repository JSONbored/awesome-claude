import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { JOB_PUBLIC_PAYMENT_GATE_SQL } from "@/lib/commercial-placement-sql";
import type { D1DatabaseLike } from "@/lib/db";
import { queryActiveJobs } from "@/lib/jobs";
import {
  MCP_SPONSOR_QUERY,
  selectMcpSponsor,
  type McpSponsorRow,
} from "@/lib/mcp-sponsor-lib";
import { POST } from "@/routes/api/listing-leads";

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
  ]);
  sendEmail.mockReset().mockResolvedValue({ accepted: false });
  sendDiscord
    .mockReset()
    .mockResolvedValue({ accepted: true, messageId: "discord-message" });
});

afterEach(() => db.close());

function sqliteSiteDb(): D1DatabaseLike {
  return {
    prepare: (sql) => ({
      bind: (...values) => {
        const statement = db.prepare(sql);
        const bindings = Object.fromEntries(
          values.map((value, index) => [
            `?${index + 1}`,
            value as SQLInputValue,
          ]),
        );
        return {
          first: async <T>() =>
            (statement.get(bindings) as T | undefined) ?? null,
          run: async () => ({
            success: true,
            meta: { changes: Number(statement.run(bindings).changes) },
          }),
          all: async <T>() => ({ results: statement.all(bindings) as T[] }),
        };
      },
    }),
  };
}

function insertSponsor(
  target: string,
  options: {
    url?: string;
    provider?: string;
    receipt?: string | null;
    starts?: string;
    expires?: string;
  } = {},
) {
  const {
    url = "https://example.com/product",
    provider = "manual",
    receipt = `example-invoice:${target}`,
    starts = startsAt,
    expires = expiresAt,
  } = options;
  db.prepare(
    `INSERT INTO commercial_placements
     (target_kind, target_key, tier, status, disclosure, starts_at, expires_at,
      campaign_slug, sponsor_name, sponsor_description, sponsor_url, checkout_provider, checkout_ref)
     VALUES ('entry', ?, 'sponsored', 'active', 'sponsored', ?, ?, ?, 'Example', 'Developer tool', ?, ?, ?)`,
  ).run(target, starts, expires, "example-launch", url, provider, receipt);
}

function activeSponsor(at: string) {
  const rows = db
    .prepare(MCP_SPONSOR_QUERY)
    .all({ "?1": at }) as McpSponsorRow[];
  return selectMcpSponsor(rows, Date.parse(at));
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

    expect(await queryActiveJobs(sqliteSiteDb())).toMatchObject([
      { slug: "featured-role", expiresAt: placementEnd },
    ]);
    const earlierEmployerEnd = expiresIn(15);
    db.prepare("UPDATE jobs_listings SET expires_at = ?").run(
      earlierEmployerEnd,
    );
    expect(await queryActiveJobs(sqliteSiteDb())).toMatchObject([
      { slug: "featured-role", expiresAt: earlierEmployerEnd },
    ]);
    db.prepare(
      "UPDATE commercial_placements SET expires_at = datetime('now','-1 second')",
    ).run();
    expect(await queryActiveJobs(sqliteSiteDb())).toEqual([]);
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

describe("MCP sponsor window", () => {
  it("only exposes one active placement during its paid window", () => {
    insertSponsor("mcp:example");
    insertSponsor("tools:other");
    expect(activeSponsor("2026-12-09T23:59:59.999Z")).toBeNull();
    expect(activeSponsor(startsAt)).toMatchObject({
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

  it("hides invalid destinations", () => {
    insertSponsor("mcp:example", { url: "https://user@example.com/product" });
    expect(activeSponsor(startsAt)).toBeNull();
  });

  it("rejects overlapping paid bookings and allows the next booking to start on expiry", () => {
    insertSponsor("mcp:example");
    expect(() => insertSponsor("mcp:other")).toThrow(
      "Invalid or overlapping MCP sponsorship window",
    );
    insertSponsor("mcp:other", {
      starts: "2027-01-08T19:00:00-05:00",
      expires: "2027-02-08T00:00:00Z",
      url: "https://example.com/next",
    });
    expect(activeSponsor(startsAt)?.href).toContain("/product?");
    expect(activeSponsor(expiresAt)?.href).toContain("/next?");
  });

  it("checks settlement and window updates while leaving the first booking active", () => {
    insertSponsor("mcp:example");
    insertSponsor("mcp:other", { receipt: null });
    const settle = db.prepare(
      "UPDATE commercial_placements SET checkout_ref = 'paid' WHERE target_key = 'mcp:other'",
    );
    expect(() => settle.run()).toThrow(
      "Invalid or overlapping MCP sponsorship window",
    );
    expect(activeSponsor(startsAt)).not.toBeNull();
    db.prepare(
      "UPDATE commercial_placements SET status = 'archived' WHERE target_key = 'mcp:example'",
    ).run();
    expect(settle.run().changes).toBe(1);
    expect(() =>
      db
        .prepare(
          "UPDATE commercial_placements SET expires_at = starts_at WHERE target_key = 'mcp:other'",
        )
        .run(),
    ).toThrow("Invalid or overlapping MCP sponsorship window");
    expect(activeSponsor(startsAt)).not.toBeNull();
  });

  it("rejects an active paid MCP booking with an invalid date", () => {
    expect(() => insertSponsor("mcp:example", { starts: "unknown" })).toThrow(
      "Invalid or overlapping MCP sponsorship window",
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
      SITE_DB: sqliteSiteDb(),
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
