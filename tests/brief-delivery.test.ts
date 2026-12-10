import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendDueBriefs } from "@/lib/brief-send.server";
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { sqliteSiteDb } from "./helpers/sqlite-site-db";

const firstCron = new Date("2026-12-13T16:00:00.000Z");
const nextCron = new Date("2026-12-13T18:17:00.000Z");
const broadcast = "https://api.resend.com/broadcasts/fixture-id";
let db: DatabaseSync;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const migration of [
    "0010_brief_issues.sql",
    "0012_brief_delivery_receipts.sql",
  ]) {
    const url = new URL(`../apps/web/migrations/${migration}`, import.meta.url);
    db.exec(readFileSync(url, "utf8"));
  }
  db.exec(`
    INSERT INTO brief_issues
      (number, slug, period_through, payload, status, generated_at, scheduled_send_at)
    VALUES (30, 'fixture', '2026-12-11', '{}', 'approved',
      '2026-12-11T00:00:00.000Z', '2026-12-13T16:00:00.000Z');
    INSERT INTO brief_deliveries (issue_number, broadcast_id) VALUES (30, 'fixture-id');
  `);
});

afterEach(() => {
  vi.unstubAllGlobals();
  db.close();
});

function runCron(now: Date) {
  return runWithCloudflareRuntime(
    new Request("https://heyclau.de/__scheduled/brief-send"),
    {
      SITE_DB: sqliteSiteDb(db),
      RESEND_API_KEY: "test-key",
      RESEND_SEGMENT_ID: "test-segment",
      RESEND_FROM: "test@example.com",
    },
    undefined,
    () => sendDueBriefs({ now }),
  );
}

function delivery() {
  return db
    .prepare("SELECT broadcast_id, send_claimed_at FROM brief_deliveries")
    .get();
}

describe("Weekly Brief broadcast retries", () => {
  it("releases a rate-limited send for the next cron and uses the same provider draft", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ status: "draft" }))
      .mockResolvedValueOnce(
        Response.json({ name: "rate_limit_exceeded" }, { status: 429 }),
      )
      .mockResolvedValueOnce(Response.json({ status: "draft" }))
      .mockResolvedValueOnce(Response.json({ id: "fixture-id" }))
      .mockResolvedValueOnce(Response.json({ status: "sent" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(runCron(firstCron)).resolves.toEqual({ sent: 0 });
    expect(delivery()).toEqual({
      broadcast_id: "fixture-id",
      send_claimed_at: null,
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      broadcast,
      `${broadcast}/send`,
    ]);

    await expect(runCron(nextCron)).resolves.toEqual({ sent: 0 });
    expect(delivery()).toEqual({
      broadcast_id: "fixture-id",
      send_claimed_at: expect.any(String),
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      broadcast,
      `${broadcast}/send`,
      broadcast,
      `${broadcast}/send`,
    ]);

    await expect(runCron(nextCron)).resolves.toEqual({ sent: 1 });
    expect(db.prepare("SELECT status FROM brief_issues").get()).toEqual({
      status: "sent",
    });
    expect(
      fetchMock.mock.calls.filter(([url]) => url === `${broadcast}/send`),
    ).toHaveLength(2);
  });

  it.each([
    ["transport error", undefined, undefined],
    ["provider error", 500, "internal_server_error"],
    ["quota rejection", 429, "monthly_quota_exceeded"],
    ["unclassified 429", 429, undefined],
  ])("holds the claim after a %s", async (_label, status, name) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ status: "draft" }));
    if (status) {
      fetchMock.mockResolvedValueOnce(Response.json({ name }, { status }));
    } else {
      fetchMock.mockRejectedValueOnce(new Error("Transport failed"));
    }
    fetchMock.mockResolvedValueOnce(Response.json({ status: "draft" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(runCron(firstCron)).resolves.toEqual({ sent: 0 });
    expect(delivery()).toEqual({
      broadcast_id: "fixture-id",
      send_claimed_at: expect.any(String),
    });
    await expect(runCron(nextCron)).resolves.toEqual({ sent: 0 });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      broadcast,
      `${broadcast}/send`,
      broadcast,
    ]);
  });
});
