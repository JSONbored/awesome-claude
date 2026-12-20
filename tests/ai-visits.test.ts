import { beforeEach, describe, expect, it, vi } from "vitest";

import { __aiSignalsTestHooks, logAiSignals } from "@/lib/ai-signals.server";
import {
  __aiVisitsTestHooks,
  MAX_AI_VISITS_PER_WINDOW,
  aiVisitDay,
  aiVisitRecorder,
  aiVisitSection,
  recordAiVisit,
} from "@/lib/ai-visits-lib";

function database(fail = false) {
  const binds: unknown[][] = [];
  const db = {
    prepare: vi.fn(() => ({
      bind: (...values: unknown[]) => {
        binds.push(values);
        return {
          first: async () => null,
          all: async () => ({ results: [] }),
          run: async () => {
            if (fail) throw new Error("no such table");
            return { success: true };
          },
        };
      },
    })),
  };
  return { db, binds };
}

function context() {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
    },
    pending,
  };
}

function request(path: string, init: RequestInit = {}, cf?: unknown) {
  const made = new Request(`https://heyclau.de${path}`, init);
  if (cf) Object.defineProperty(made, "cf", { value: cf });
  return made;
}

beforeEach(() => {
  __aiSignalsTestHooks.reset();
  __aiVisitsTestHooks.reset();
});

describe("aiVisitSection", () => {
  it("names the part of the site from a fixed list", () => {
    expect(aiVisitSection("https://heyclau.de/")).toBe("/");
    expect(aiVisitSection("https://heyclau.de/entry/mcp/some-server")).toBe(
      "/entry/mcp",
    );
    expect(aiVisitSection("https://heyclau.de/entry/unknown/x")).toBe("/entry");
    expect(aiVisitSection("https://heyclau.de/api/mcp")).toBe("/api/mcp");
    expect(aiVisitSection("https://heyclau.de/api/votes")).toBe("/api");
    expect(aiVisitSection("https://heyclau.de/compare/a-vs-b")).toBe(
      "/compare",
    );
    expect(aiVisitSection("https://heyclau.de/llms.txt")).toBe("/llms.txt");
  });

  it("never returns text the caller chose", () => {
    expect(aiVisitSection("https://heyclau.de/wp-admin/setup.php")).toBe(
      "other",
    );
    expect(aiVisitSection("https://heyclau.de/%3Cscript%3E")).toBe("other");
    expect(aiVisitSection("not a url")).toBe("other");
  });
});

describe("recordAiVisit", () => {
  const visit = {
    kind: "crawler",
    operator: "anthropic",
    token: "Claude-User",
    purpose: "user",
    verified: true,
    section: "/entry/mcp",
  } as const;

  it("adds one hit to the day's row", async () => {
    const { db, binds } = database();
    expect(await recordAiVisit(db, visit, "2026-12-20")).toBe(true);
    expect(binds).toEqual([
      [
        "2026-12-20",
        "crawler",
        "anthropic",
        "Claude-User",
        "user",
        1,
        "/entry/mcp",
      ],
    ]);
    expect(aiVisitDay(new Date("2026-12-20T23:59:59Z"))).toBe("2026-12-20");
  });

  it("does nothing without a database and survives a failed write", async () => {
    expect(await recordAiVisit(null, visit)).toBe(false);
    expect(await recordAiVisit(database(true).db, visit)).toBe(false);
  });
});

describe("aiVisitRecorder", () => {
  it("needs both the site database and waitUntil", () => {
    const { db } = database();
    const { ctx } = context();
    expect(aiVisitRecorder(request("/"), {}, ctx)).toBeNull();
    expect(aiVisitRecorder(request("/"), { SITE_DB: db }, null)).toBeNull();
    expect(aiVisitRecorder(request("/"), { SITE_DB: db }, ctx)).not.toBeNull();
  });

  it("finds the bindings on the request when no env is handed over", async () => {
    const { db, binds } = database();
    const { ctx, pending } = context();
    const made = Object.assign(request("/"), {
      runtime: { cloudflare: { env: { SITE_DB: db }, context: ctx } },
    });
    logAiSignals(Object.assign(made, {}), undefined, undefined);
    expect(binds).toHaveLength(0);
    const withAgent = Object.assign(
      request("/browse", { headers: { "user-agent": "Claude-User" } }),
      {
        runtime: { cloudflare: { env: { SITE_DB: db }, context: ctx } },
      },
    );
    logAiSignals(withAgent, undefined, undefined);
    await Promise.all(pending);
    expect(binds[0]?.slice(1)).toEqual([
      "crawler",
      "anthropic",
      "Claude-User",
      "user",
      0,
      "/browse",
    ]);
  });

  it("caps the writes one isolate makes in a window", async () => {
    const { db, binds } = database();
    const { ctx, pending } = context();
    for (let i = 0; i < MAX_AI_VISITS_PER_WINDOW + 25; i += 1) {
      logAiSignals(
        request("/browse", { headers: { "user-agent": "GPTBot" } }),
        { SITE_DB: db },
        ctx,
      );
    }
    await Promise.all(pending);
    expect(binds).toHaveLength(MAX_AI_VISITS_PER_WINDOW);
  });
});

describe("logAiSignals and the daily counts", () => {
  it("counts a verified crawler as verified, in both sinks", async () => {
    const { db, binds } = database();
    const { ctx, pending } = context();
    const writeDataPoint = vi.fn();
    logAiSignals(
      request(
        "/entry/skills/x",
        { headers: { "user-agent": "ChatGPT-User/1.0" } },
        {
          verifiedBotCategory: "AI Assistant",
        },
      ),
      { SITE_DB: db, AI_SIGNALS: { writeDataPoint } },
      ctx,
    );
    await Promise.all(pending);
    expect(binds[0]?.slice(1)).toEqual([
      "crawler",
      "openai",
      "ChatGPT-User",
      "user",
      1,
      "/entry/skills",
    ]);
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
  });

  it("counts a person arriving from an assistant", async () => {
    const { db, binds } = database();
    const { ctx, pending } = context();
    logAiSignals(
      request("/entry/mcp/x", {
        headers: { referer: "https://claude.ai/chat/1" },
      }),
      { SITE_DB: db },
      ctx,
    );
    await Promise.all(pending);
    expect(binds[0]?.slice(1)).toEqual([
      "referral",
      "claude",
      "claude",
      "referral",
      0,
      "/entry/mcp",
    ]);
  });

  it("writes nothing for an ordinary visitor", async () => {
    const { db, binds } = database();
    const { ctx, pending } = context();
    logAiSignals(
      request("/browse", {
        headers: {
          "user-agent": "Mozilla/5.0 Chrome/158.0",
          referer: "https://www.google.com/",
        },
      }),
      { SITE_DB: db },
      ctx,
    );
    await Promise.all(pending);
    expect(binds).toHaveLength(0);
  });
});
