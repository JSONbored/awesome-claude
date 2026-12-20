import { beforeEach, describe, expect, it } from "vitest";

import type { D1DatabaseLike } from "@/lib/db";
import { forgetAllGood } from "@/lib/last-good";
import { forgetStatusReport, loadStatusReport } from "@/lib/status.server";

const NOW = new Date("2026-12-20T12:00:00Z");

function fakeDb(answer: (sql: string, values: unknown[]) => unknown[]) {
  const queries: string[] = [];
  const db: D1DatabaseLike = {
    prepare: (sql) => ({
      bind: (...values) => ({
        first: async () => null,
        run: async () => ({ success: true }),
        all: async <T>() => {
          queries.push(sql);
          return { results: answer(sql, values) as T[] };
        },
      }),
    }),
  };
  return { db, queries };
}

const upToday = (sql: string) =>
  sql.includes("status_checks_daily")
    ? ["site", "api", "mcp", "feeds", "npm"].map((service) => ({
        day: "2026-12-20",
        service,
        checks: 10,
        failures: 0,
        latency_ms_total: 3000,
        last_checked_at: "2026-12-20T11:55:00.000Z",
        last_ok: 1,
      }))
    : [];

describe("loadStatusReport", () => {
  beforeEach(() => {
    forgetStatusReport();
    forgetAllGood();
  });

  it("reads the last 90 days and reuses the answer for a minute", async () => {
    const { db, queries } = fakeDb((sql, values) => {
      expect(values).toEqual(["2026-09-22"]);
      return upToday(sql);
    });
    const report = await loadStatusReport(NOW, db);
    expect(report.overall).toBe("operational");
    expect(queries).toHaveLength(2);
    await loadStatusReport(new Date(NOW.getTime() + 30_000), db);
    expect(queries).toHaveLength(2);
    await loadStatusReport(new Date(NOW.getTime() + 61_000), db);
    expect(queries).toHaveLength(4);
  });

  it("answers with an empty report without a database or when the query fails", async () => {
    expect((await loadStatusReport(NOW, null)).overall).toBe("unknown");
    const { db } = fakeDb(() => {
      throw new Error("D1_ERROR: no such table: status_checks_daily");
    });
    const report = await loadStatusReport(NOW, db);
    expect(report.overall).toBe("unknown");
    expect(report.incidents).toEqual([]);
  });

  it("keeps showing the last report read when the database stops answering", async () => {
    await loadStatusReport(NOW, fakeDb(upToday).db);
    const later = new Date(NOW.getTime() + 120_000);
    const { db } = fakeDb(() => {
      throw new Error("D1_ERROR 7500");
    });
    expect((await loadStatusReport(later, db)).overall).toBe("operational");
    expect((await loadStatusReport(later, null)).overall).toBe("operational");
  });
});
