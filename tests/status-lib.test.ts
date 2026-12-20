import { describe, expect, it } from "vitest";

import {
  buildStatusReport,
  STATUS_SERVICES,
  STATUS_WINDOW_DAYS,
  statusDays,
  statusDurationLabel,
  type StatusDayRow,
} from "@/lib/status-lib";

const NOW = new Date("2026-12-20T12:00:00Z");

function row(
  service: string,
  day: string,
  over: Partial<StatusDayRow> = {},
): StatusDayRow {
  return {
    day,
    service,
    checks: 144,
    failures: 0,
    latency_ms_total: 144 * 300,
    last_checked_at: `${day}T11:50:00.000Z`,
    last_ok: 1,
    ...over,
  };
}

describe("status report", () => {
  it("lists the last 90 UTC days, oldest first", () => {
    const days = statusDays(NOW);
    expect(days).toHaveLength(STATUS_WINDOW_DAYS);
    expect(days.at(-1)).toBe("2026-12-20");
    expect(days[0]).toBe("2026-09-22");
  });

  it("is unknown with no rows, and every day has no data", () => {
    const report = buildStatusReport([], [], NOW);
    expect(report.overall).toBe("unknown");
    expect(report.checkedAt).toBeNull();
    expect(report.services.map((s) => s.id)).toEqual(
      STATUS_SERVICES.map((s) => s.id),
    );
    expect(report.services[0]).toMatchObject({
      state: "unknown",
      uptimePct: null,
      avgLatencyMs: null,
    });
    expect(report.services[0].days.every((d) => d.state === "none")).toBe(true);
  });

  it("is operational when every service passed a recent check", () => {
    const rows = STATUS_SERVICES.map((s) => row(s.id, "2026-12-20"));
    const report = buildStatusReport(rows, [], NOW);
    expect(report.overall).toBe("operational");
    expect(report.checkedAt).toBe("2026-12-20T11:50:00.000Z");
    expect(report.services[0]).toMatchObject({
      state: "up",
      uptimePct: 100,
      avgLatencyMs: 300,
    });
    expect(report.services[0].days.at(-1)).toEqual({
      day: "2026-12-20",
      state: "up",
      uptimePct: 100,
    });
  });

  it("is degraded when a service failed its last check, and grades each day", () => {
    const rows = [
      ...STATUS_SERVICES.map((s) => row(s.id, "2026-12-20")),
      row("mcp", "2026-12-20", { failures: 3, last_ok: 0 }),
      row("mcp", "2026-12-19", { failures: 100 }),
      row("mcp", "2026-12-18", { checks: 0, latency_ms_total: 0 }),
    ];
    // The later mcp row for the same day replaces the earlier one.
    const report = buildStatusReport(rows, [], NOW);
    const mcp = report.services.find((s) => s.id === "mcp")!;
    expect(report.overall).toBe("degraded");
    expect(mcp.state).toBe("down");
    expect(mcp.days.at(-1)!.state).toBe("partial");
    expect(mcp.days.at(-2)!.state).toBe("down");
    expect(mcp.days.at(-3)!.state).toBe("none");
    expect(mcp.uptimePct).toBe(64.24);
  });

  it("shows a service as unknown when its last check is stale", () => {
    const rows = STATUS_SERVICES.map((s) =>
      row(s.id, "2026-12-20", { last_checked_at: "2026-12-20T09:00:00.000Z" }),
    );
    const report = buildStatusReport(rows, [], NOW);
    expect(report.overall).toBe("unknown");
    expect(report.services[0].uptimePct).toBe(100);
  });

  it("names the service of an incident and measures how long it lasted", () => {
    const report = buildStatusReport(
      [],
      [
        {
          id: 2,
          service: "mcp",
          started_at: "2026-12-20T11:00:00Z",
          resolved_at: null,
          detail: "HTTP 503",
        },
        {
          id: 1,
          service: "api",
          started_at: "2026-12-19T10:00:00Z",
          resolved_at: "2026-12-19T10:20:00Z",
          detail: "",
        },
        {
          id: 0,
          service: "gone",
          started_at: "2026-12-18T10:00:00Z",
          resolved_at: "2026-12-18T10:00:05Z",
          detail: "",
        },
      ],
      NOW,
    );
    expect(report.incidents[0]).toMatchObject({
      service: "MCP server",
      resolvedAt: null,
      minutes: 60,
    });
    expect(report.incidents[1]).toMatchObject({
      service: "Registry API",
      minutes: 20,
    });
    expect(report.incidents[2]).toMatchObject({ service: "gone", minutes: 1 });
  });

  it("words a duration in minutes, hours or days", () => {
    expect(statusDurationLabel(1)).toBe("1 minute");
    expect(statusDurationLabel(45)).toBe("45 minutes");
    expect(statusDurationLabel(180)).toBe("3 hours");
    expect(statusDurationLabel(60 * 72)).toBe("3 days");
  });
});
