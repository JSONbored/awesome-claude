import { beforeEach, describe, expect, it, vi } from "vitest";

// The registry-wide jobs run in GitHub Actions (lib/scheduled-jobs.server.ts); the Worker keeps only the Weekly
// Brief preview and send (lib/brief-send.server.ts, plugins/newsletter-digest-scheduled.ts), which fit Workers Free.
const mocks = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  sendDiscordMessage: vi.fn(),
  siteDb: undefined as unknown,
  buildBriefEmail: vi.fn(),
  getDirectoryEntries: vi.fn(),
  getJobs: vi.fn(),
  refreshSourceRepoSignalsForEntries: vi.fn(),
  upsertBriefDraft: vi.fn(),
  claimBriefDelivery: vi.fn(),
  getBriefDelivery: vi.fn(),
  hasBriefPreviewReceipt: vi.fn(),
  saveBriefDelivery: vi.fn(),
  saveBriefPreviewReceipt: vi.fn(),
  getLatestDraft: vi.fn(),
  getDueApprovedBriefs: vi.fn(),
  markBriefSent: vi.fn(),
  releaseBriefDeliveryClaim: vi.fn(),
  submitResendEmail: vi.fn(),
  createResendBroadcast: vi.fn(),
  getResendBroadcastStatus: vi.fn(),
  sendResendBroadcast: vi.fn(),
  recordUmamiEvent: vi.fn(),
  buildWeeklyBrief: vi.fn(),
  runWithCloudflareRuntime: vi.fn(async (_request, _env, _context, callback) =>
    callback(),
  ),
}));

vi.mock("@/lib/notify.server", () => ({
  sendDiscordMessage: mocks.sendDiscordMessage,
}));
vi.mock("nitro", () => ({ definePlugin: (setup: unknown) => setup }));
vi.mock("@/lib/cloudflare-env.server", () => ({
  getEnvString: (name: string) => mocks.env[name] ?? "",
  getCloudflareBinding: () => mocks.siteDb,
  runWithCloudflareRuntime: mocks.runWithCloudflareRuntime,
}));
vi.mock("@/lib/content.server", () => ({
  getDirectoryEntries: mocks.getDirectoryEntries,
}));
vi.mock("@/lib/jobs", async () => ({
  getJobs: mocks.getJobs,
  toPublicJobListing: (await import("@/lib/jobs-lib")).toPublicJobListing,
}));
vi.mock("@/lib/source-repo-signals.server", () => ({
  refreshSourceRepoSignalsForEntries: mocks.refreshSourceRepoSignalsForEntries,
}));
vi.mock("@/lib/brief-issues.server", () => ({
  claimBriefDelivery: mocks.claimBriefDelivery,
  getBriefDelivery: mocks.getBriefDelivery,
  hasBriefPreviewReceipt: mocks.hasBriefPreviewReceipt,
  saveBriefDelivery: mocks.saveBriefDelivery,
  saveBriefPreviewReceipt: mocks.saveBriefPreviewReceipt,
  upsertBriefDraft: mocks.upsertBriefDraft,
  getLatestDraft: mocks.getLatestDraft,
  getDueApprovedBriefs: mocks.getDueApprovedBriefs,
  markBriefSent: mocks.markBriefSent,
  releaseBriefDeliveryClaim: mocks.releaseBriefDeliveryClaim,
}));
vi.mock("@/lib/newsletter-send.server", () => ({
  createResendBroadcast: mocks.createResendBroadcast,
  getResendBroadcastStatus: mocks.getResendBroadcastStatus,
  submitResendEmail: mocks.submitResendEmail,
  sendResendBroadcast: mocks.sendResendBroadcast,
  recordUmamiEvent: mocks.recordUmamiEvent,
}));
vi.mock("@/lib/brief-email", () => ({
  buildBriefEmail: mocks.buildBriefEmail,
}));
vi.mock("@heyclaude/registry/weekly-brief", () => ({
  buildWeeklyBrief: mocks.buildWeeklyBrief,
}));

import {
  runBriefDraftGeneration,
  runIndexNowSubmission,
  runSourceRepoSignalsRefresh,
} from "@/lib/scheduled-jobs.server";
import {
  BRIEF_PREVIEW_WINDOW_MS,
  sendDueBriefs,
  sendFreshBriefDraftPreview,
} from "@/lib/brief-send.server";
import setupNewsletterScheduled from "../apps/web/plugins/newsletter-digest-scheduled";

const NOW = Date.parse("2026-11-27T18:17:00.000Z");
const SECRETS = {
  BRIEF_REVIEW_EMAIL: "review@example.com",
  NEWSLETTER_CONFIRM_SECRET: "secret",
  RESEND_API_KEY: "re_test",
  RESEND_FROM: "brief@example.com",
  RESEND_SEGMENT_ID: "segment",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env = {};
  mocks.siteDb = undefined;
  mocks.buildBriefEmail.mockReturnValue({
    subject: "Weekly Brief",
    html: "<p>brief</p>",
    text: "brief",
  });
  mocks.hasBriefPreviewReceipt.mockResolvedValue(false);
  mocks.saveBriefPreviewReceipt.mockResolvedValue(undefined);
  mocks.submitResendEmail.mockResolvedValue({
    accepted: true,
    messageId: "preview-id",
  });
  mocks.getJobs.mockResolvedValue([]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("source-repo signals job", () => {
  it("refreshes the signals for the directory entries", async () => {
    const entries = [{ repoUrl: "https://github.com/example/tool" }];
    mocks.getDirectoryEntries.mockResolvedValue(entries);
    mocks.refreshSourceRepoSignalsForEntries.mockResolvedValue({
      refreshed: 1,
    });
    await expect(runSourceRepoSignalsRefresh()).resolves.toEqual({
      refreshed: 1,
    });
    expect(mocks.refreshSourceRepoSignalsForEntries).toHaveBeenCalledWith(
      entries,
    );
  });
});

describe("IndexNow job", () => {
  const entry = (slug: string, stamp: string, canonicalUrl?: string) => ({
    category: "mcp",
    slug,
    contentUpdatedAt: stamp,
    canonicalUrl,
  });

  it("submits only the entries changed in the window, on same-host URLs", async () => {
    mocks.getDirectoryEntries.mockResolvedValue([
      entry(
        "fresh",
        "2026-11-27T10:00:00.000Z",
        "https://heyclau.de/entry/mcp/fresh",
      ),
      entry(
        "foreign",
        "2026-11-27T09:00:00.000Z",
        "https://elsewhere.example/x",
      ),
      entry(
        "dupe",
        "2026-11-27T09:00:00.000Z",
        "https://heyclau.de/entry/mcp/fresh",
      ),
      entry("stale", "2026-11-20T10:00:00.000Z"),
    ]);
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }));
    const result = await runIndexNowSubmission({
      now: NOW,
      fetcher: fetcher as never,
    });
    expect(result).toEqual({ submitted: 2, status: 200 });
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]!.body));
    expect(body.urlList).toEqual([
      "https://heyclau.de/entry/mcp/fresh",
      "https://heyclau.de/entry/mcp/foreign",
    ]);
    expect(body.keyLocation).toBe(
      "https://heyclau.de/48486ebc7ddc47af875118345161ae70.txt",
    );
  });

  it("submits nothing when nothing changed or it is disabled", async () => {
    const fetcher = vi.fn();
    mocks.getDirectoryEntries.mockResolvedValue([
      entry("stale", "2026-11-01T00:00:00.000Z"),
    ]);
    await expect(
      runIndexNowSubmission({ now: NOW, fetcher: fetcher as never }),
    ).resolves.toEqual({
      submitted: 0,
      status: null,
    });
    mocks.env.INDEXNOW_DISABLED = "1";
    await expect(
      runIndexNowSubmission({ now: NOW, fetcher: fetcher as never }),
    ).resolves.toEqual({
      submitted: 0,
      status: null,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("Weekly Brief draft job", () => {
  it("persists the draft for the brief's period", async () => {
    mocks.getDirectoryEntries.mockResolvedValue([]);
    mocks.buildWeeklyBrief.mockReturnValue({
      period: { through: "2026-11-27" },
      summary: { newEntryCount: 3 },
    });
    mocks.upsertBriefDraft.mockResolvedValue(true);
    const result = await runBriefDraftGeneration({ now: new Date(NOW) });
    expect(result).toEqual({ wrote: true, periodThrough: "2026-11-27" });
    expect(mocks.upsertBriefDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: "weekly-brief-2026-11-27",
        periodThrough: "2026-11-27",
      }),
    );
  });

  it("snapshots up to three published editorial roles without private job fields", async () => {
    const role = {
      slug: "agent-engineer",
      status: "active",
      tier: "free",
      source: "curated",
      title: "Agent Engineer",
      company: "Example",
      location: "Remote (US)",
      applyUrl: "https://example.com/careers/agent-engineer",
      postedByEmail: "private@example.com",
    };
    mocks.getDirectoryEntries.mockResolvedValue([]);
    mocks.getJobs.mockResolvedValue([
      { ...role, slug: "paid", tier: "sponsored" },
      { ...role, slug: "expired", expiresAt: "2026-11-25T00:00:00.000Z" },
      { ...role, slug: "submitted", source: "email" },
      role,
      { ...role, slug: "second" },
      { ...role, slug: "third" },
      { ...role, slug: "fourth" },
    ]);
    mocks.buildWeeklyBrief.mockReturnValue({
      period: { through: "2026-11-27" },
      sections: {},
    });
    await runBriefDraftGeneration({ now: new Date(NOW) });
    expect(
      mocks.upsertBriefDraft.mock.calls[0]?.[0].payload.sections.jobs,
    ).toEqual(
      ["agent-engineer", "second", "third"].map((slug) => ({
        title: "Agent Engineer at Example",
        url: `https://heyclau.de/jobs/${slug}`,
        description: "Remote (US)",
        category: "jobs",
      })),
    );
  });
});

describe("Weekly Brief preview (Worker cron)", () => {
  const draft = (generatedAt: string) => ({
    number: 28,
    period_through: "2026-11-27",
    generated_at: generatedAt,
    payload: { summary: {} },
  });

  it("records provider acceptance and skips a draft with a receipt", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: true,
    });
    expect(mocks.submitResendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "review@example.com",
        idempotencyKey: "heyclaude/brief-preview/28/2026-11-27",
      }),
    );
    expect(mocks.saveBriefPreviewReceipt).toHaveBeenCalledWith(
      28,
      "preview-id",
    );
    mocks.hasBriefPreviewReceipt.mockResolvedValue(true);
    await expect(
      sendFreshBriefDraftPreview({ now: NOW + 6 * 60 * 60 * 1000 }),
    ).resolves.toEqual({ sent: false });
    expect(mocks.submitResendEmail).toHaveBeenCalledOnce();
  });

  it("shows the maintainer the sponsor booked for the next send slot", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    const binds: unknown[][] = [];
    mocks.siteDb = {
      prepare: () => ({
        bind: (...values: unknown[]) => {
          binds.push(values);
          return {
            all: async () => ({
              results: [
                {
                  target_key: "mcp:example",
                  campaign_slug: "example-launch",
                  sponsor_name: "Example",
                  sponsor_description: "Developer tool",
                  sponsor_url: "https://example.com/product",
                  starts_at: "2026-11-25T00:00:00.000Z",
                  expires_at: "2026-12-25T00:00:00.000Z",
                },
              ],
            }),
          };
        },
      }),
    };
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: true,
    });
    expect(binds).toEqual([["2026-11-29T16:00:00.000Z"]]);
    expect(mocks.buildBriefEmail.mock.calls[0]?.[0].brief.sponsors).toEqual([
      {
        target: "mcp:example",
        entries: ["mcp:example"],
        campaign: "example-launch",
        name: "Example",
        description: "Developer tool",
        href: "https://example.com/product?utm_source=heyclaude&utm_medium=sponsorship&utm_campaign=example-launch",
      },
    ]);
  });

  it("still sends the preview without a sponsor block when the sponsor lookup fails", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    mocks.siteDb = {
      prepare: () => ({
        bind: () => ({
          all: async () => {
            throw new Error("D1 unavailable");
          },
        }),
      }),
    };
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: true,
    });
    expect(mocks.buildBriefEmail.mock.calls[0]?.[0].brief.sponsors).toEqual([]);
    expect(mocks.submitResendEmail).toHaveBeenCalledOnce();
  });

  it("does nothing without its secrets or a draft", async () => {
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: false,
    });
    expect(mocks.getLatestDraft).not.toHaveBeenCalled();
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(null);
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: false,
    });
  });

  it("retries rejected previews on a later cron using the same provider request", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    mocks.submitResendEmail.mockResolvedValueOnce({ accepted: false });
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: false,
    });
    expect(mocks.saveBriefPreviewReceipt).not.toHaveBeenCalled();
    await expect(
      sendFreshBriefDraftPreview({ now: NOW + 6 * 60 * 60 * 1000 }),
    ).resolves.toEqual({ sent: true });
    expect(mocks.submitResendEmail.mock.calls[0]).toEqual(
      mocks.submitResendEmail.mock.calls[1],
    );
    expect(mocks.saveBriefPreviewReceipt).toHaveBeenCalledOnce();
  });

  it("reuses the provider's idempotency key after a receipt write fails", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    mocks.saveBriefPreviewReceipt.mockRejectedValueOnce(
      new Error("D1 unavailable"),
    );
    await expect(sendFreshBriefDraftPreview({ now: NOW })).rejects.toThrow(
      "D1 unavailable",
    );
    await expect(
      sendFreshBriefDraftPreview({ now: NOW + 6 * 60 * 60 * 1000 }),
    ).resolves.toEqual({ sent: true });
    expect(mocks.submitResendEmail.mock.calls[0]).toEqual(
      mocks.submitResendEmail.mock.calls[1],
    );
    expect(mocks.saveBriefPreviewReceipt).toHaveBeenLastCalledWith(
      28,
      "preview-id",
    );
  });

  it("does not record a receipt without a provider message ID", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(draft("2026-11-27T14:00:43.974Z"));
    mocks.submitResendEmail.mockResolvedValueOnce({ accepted: true });
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: false,
    });
    expect(mocks.saveBriefPreviewReceipt).not.toHaveBeenCalled();
  });

  it("stops attempting the preview at the retry cutoff", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockResolvedValue(
      draft(new Date(NOW - BRIEF_PREVIEW_WINDOW_MS).toISOString()),
    );
    await expect(sendFreshBriefDraftPreview({ now: NOW })).resolves.toEqual({
      sent: false,
    });
    expect(mocks.submitResendEmail).not.toHaveBeenCalled();
  });
});

describe("Weekly Brief send (Worker cron)", () => {
  it("reconciles completed sends and requests delivery only after recording the draft", async () => {
    mocks.env = {
      ...SECRETS,
      DISCORD_WEBHOOK_URL: "https://discord.example/webhook",
    };
    mocks.getDueApprovedBriefs.mockResolvedValue([
      { number: 27, period_through: "2026-11-20", payload: {} },
      { number: 28, period_through: "2026-11-27", payload: {} },
    ]);
    mocks.getBriefDelivery
      .mockResolvedValueOnce({
        broadcast_id: "sent-id",
        send_claimed_at: "earlier",
      })
      .mockResolvedValueOnce(null);
    mocks.createResendBroadcast.mockResolvedValueOnce({
      ok: true,
      id: "new-id",
    });
    mocks.saveBriefDelivery.mockResolvedValueOnce({
      broadcast_id: "new-id",
      send_claimed_at: null,
    });
    mocks.getResendBroadcastStatus
      .mockResolvedValueOnce("sent")
      .mockResolvedValueOnce("draft");
    mocks.markBriefSent.mockResolvedValueOnce(true);
    mocks.claimBriefDelivery.mockResolvedValueOnce(true);
    mocks.sendResendBroadcast.mockResolvedValueOnce({ ok: true });
    await expect(sendDueBriefs({ now: new Date(NOW) })).resolves.toEqual({
      sent: 1,
    });
    expect(mocks.sendDiscordMessage).toHaveBeenCalledExactlyOnceWith(
      mocks.env.DISCORD_WEBHOOK_URL,
      "Weekly Brief #27 sent.",
    );
    expect(mocks.markBriefSent).toHaveBeenCalledWith(27);
    expect(mocks.markBriefSent).not.toHaveBeenCalledWith(28);
    expect(mocks.saveBriefDelivery).toHaveBeenCalledWith(28, "new-id");
    expect(mocks.claimBriefDelivery).toHaveBeenCalledWith(28);
    expect(mocks.sendResendBroadcast).toHaveBeenCalledExactlyOnceWith(
      "re_test",
      "new-id",
    );
  });

  it("does not announce an already reconciled issue twice", async () => {
    mocks.env = {
      ...SECRETS,
      DISCORD_WEBHOOK_URL: "https://discord.example/webhook",
    };
    mocks.getDueApprovedBriefs.mockResolvedValue([{ number: 27, payload: {} }]);
    mocks.getBriefDelivery.mockResolvedValueOnce({ broadcast_id: "sent-id" });
    mocks.getResendBroadcastStatus.mockResolvedValueOnce("sent");
    mocks.markBriefSent.mockResolvedValueOnce(false);
    await sendDueBriefs({ now: new Date(NOW) });
    expect(mocks.sendDiscordMessage).not.toHaveBeenCalled();
  });

  it("leaves a previously claimed send for reconciliation while the provider reports draft", async () => {
    mocks.env = { ...SECRETS };
    mocks.getDueApprovedBriefs.mockResolvedValue([{ number: 28, payload: {} }]);
    mocks.getBriefDelivery.mockResolvedValueOnce({
      broadcast_id: "saved-id",
      send_claimed_at: "earlier",
    });
    mocks.getResendBroadcastStatus.mockResolvedValueOnce("draft");
    await expect(sendDueBriefs({ now: new Date(NOW) })).resolves.toEqual({
      sent: 0,
    });
    expect(mocks.createResendBroadcast).not.toHaveBeenCalled();
    expect(mocks.sendResendBroadcast).not.toHaveBeenCalled();
  });

  it("skips without the Resend secrets", async () => {
    await expect(sendDueBriefs()).resolves.toEqual({ sent: 0 });
    expect(mocks.getDueApprovedBriefs).not.toHaveBeenCalled();
  });
});

describe("newsletter scheduled plugin", () => {
  type Handler = (payload: {
    controller?: { cron?: string };
    env: unknown;
    context: unknown;
  }) => Promise<void>;

  function handler() {
    let found: Handler | undefined;
    (setupNewsletterScheduled as unknown as (app: unknown) => void)({
      hooks: {
        hook(name: string, callback: Handler) {
          if (name === "cloudflare:scheduled") found = callback;
        },
      },
    });
    return found!;
  }

  it("runs the preview and send on its two crons only", async () => {
    mocks.getDueApprovedBriefs.mockResolvedValue([]);
    await handler()({
      controller: { cron: "0 5 * * *" },
      env: {},
      context: {},
    });
    expect(mocks.runWithCloudflareRuntime).not.toHaveBeenCalled();

    for (const cron of ["17 */6 * * *", "0 16 * * SUN"]) {
      await handler()({ controller: { cron }, env: {}, context: {} });
    }
    expect(mocks.runWithCloudflareRuntime).toHaveBeenCalledTimes(2);
  });

  it("keeps sending when the preview fails", async () => {
    mocks.env = { ...SECRETS };
    mocks.getLatestDraft.mockRejectedValue(new Error("d1 offline"));
    mocks.getDueApprovedBriefs.mockResolvedValue([]);
    await handler()({
      controller: { cron: "17 */6 * * *" },
      env: {},
      context: {},
    });
    expect(mocks.getDueApprovedBriefs).toHaveBeenCalledOnce();
  });
});
