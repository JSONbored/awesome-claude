import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import {
  sendListingNotice,
  recordListingDelivery,
} from "@/lib/listing-inbox.server";
import { sqliteSiteDb } from "./helpers/sqlite-site-db";

let db: DatabaseSync;
const send = vi.fn();
const runtime = <T>(run: () => T, key = "test") =>
  runWithCloudflareRuntime(
    new Request("https://example.org/"),
    { SITE_DB: sqliteSiteDb(db), RESEND_API_KEY: key },
    null,
    run,
  );
function insert(tier = "featured", kind = "tool") {
  db.prepare(
    `INSERT INTO listing_leads (kind,tier_interest,contact_name,contact_email,company_name,listing_title,website_url,message)
 VALUES (?,?,'Alex','submitter@example.org','Demo','<b>Example</b>',NULL,'A question & details')`,
  ).run(kind, tier);
}
const configure = () =>
  db.exec("INSERT INTO listing_inbox_config VALUES(1,'inbox@example.org')");
const rows = () =>
  db
    .prepare(
      "SELECT lead_id,state,attempts FROM listing_inbox_notices ORDER BY lead_id",
    )
    .all();

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const file of ["0003_commercial_leads.sql", "0022_listing_inbox.sql"])
    db.exec(
      readFileSync(
        new URL("../apps/web/migrations/" + file, import.meta.url),
        "utf8",
      ),
    );
  send
    .mockReset()
    .mockImplementation(async () => Response.json({ id: "notice-id" }));
  vi.stubGlobal("fetch", send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  db.close();
});

describe("listing inbox", () => {
  it("queues only opted-in placement inquiries and sends once to the configured mailbox", async () => {
    insert();
    configure();
    insert("free");
    insert("featured", "job");
    insert("sponsored");
    expect(rows()).toEqual([{ lead_id: 4, state: "pending", attempts: 0 }]);
    await runtime(sendListingNotice, "");
    expect(send).not.toHaveBeenCalled();
    await Promise.all([runtime(sendListingNotice), runtime(sendListingNotice)]);
    await runtime(sendListingNotice);
    expect(send).toHaveBeenCalledTimes(1);
    const { body, headers } = send.mock.calls[0][1];
    expect(headers["Idempotency-Key"]).toBe("heyclaude/listing-inbox/lead-4");
    const mail = JSON.parse(body);
    expect(mail.to).toBe("inbox@example.org");
    expect(mail.subject).toBe("HeyClaude listing inquiry #4");
    expect(mail.html).not.toContain("<b>Example");
    expect(mail.html).toContain("&lt;b&gt;Example");
    expect(mail.text).toContain("submitter@example.org");
    expect(rows()).toEqual([{ lead_id: 4, state: "accepted", attempts: 1 }]);
  });
  it("delivers grouped requests with one receipt and ignores unrelated hooks", async () => {
    configure();
    insert();
    insert();
    db.exec("UPDATE listing_inbox_notices SET batch='group'");
    await runtime(sendListingNotice);
    const mail = JSON.parse(send.mock.calls[0][1].body);
    expect(mail.subject).toContain("(2)");
    expect(mail.text).toContain("#1");
    expect(mail.text).toContain("#2");
    for (const event of [
      {},
      { type: "email.opened", data: { email_id: "notice-id" } },
      { type: "email.delivered", data: { email_id: "other" } },
    ])
      await runtime(() => recordListingDelivery(event));
    expect(rows().map((r) => r.state)).toEqual(["accepted", "accepted"]);
    for (const type of ["email.delivered", "email.bounced"])
      await runtime(() =>
        recordListingDelivery({ type, data: { email_id: "notice-id" } }),
      );
    expect(rows().map((r) => r.state)).toEqual(["delivered", "delivered"]);
  });
  it.each([
    ["email.bounced", "bounced"],
    ["email.failed", "failed"],
  ])("records %s", async (type, state) => {
    configure();
    insert();
    await runtime(sendListingNotice);
    await runtime(() =>
      recordListingDelivery({ type, data: { email_id: "notice-id" } }),
    );
    await runtime(sendListingNotice);
    expect(rows()[0].state).toBe(state);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("retries a temporary failure under the same key and stops before expiry", async () => {
    configure();
    insert();
    send.mockImplementation(async () => new Response(null, { status: 503 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await runtime(sendListingNotice);
    await runtime(sendListingNotice);
    expect(send).toHaveBeenCalledTimes(1);
    db.exec(
      "UPDATE listing_inbox_notices SET last_attempt=datetime('now','-6 minutes')",
    );
    await runtime(sendListingNotice);
    expect(send.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        headers: send.mock.calls[1][1].headers,
        body: send.mock.calls[1][1].body,
      }),
    );
    db.exec(
      "UPDATE listing_inbox_notices SET first_attempt=datetime('now','-19 hours'),last_attempt=datetime('now','-6 minutes')",
    );
    await runtime(sendListingNotice);
    expect(send).toHaveBeenCalledTimes(2);
    expect(rows()[0].state).toBe("review");
    warn.mockRestore();
  });
});
