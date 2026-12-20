/**
 * The public status page: turn the probe's daily counts and incident rows into
 * what the page shows. The rows are written by scripts/ci/status-probe.mjs.
 */

/** The services shown, in order. The ids match scripts/lib/status-probe-lib.mjs. */
export const STATUS_SERVICES = [
  { id: "site", label: "Website", detail: "heyclau.de pages" },
  { id: "api", label: "Registry API", detail: "/api/registry" },
  { id: "mcp", label: "MCP server", detail: "/api/mcp" },
  { id: "feeds", label: "Feeds", detail: "RSS, Atom and JSON" },
  { id: "npm", label: "npm package", detail: "@heyclaude/mcp on npm" },
] as const;

export const STATUS_WINDOW_DAYS = 90;
/** How often the probe runs, for the page's own wording. */
export const STATUS_PROBE_INTERVAL_MINUTES = 10;
/** A service with no check for this long is shown as unknown, not up. */
export const STATUS_STALE_MINUTES = 45;

export type StatusDayRow = {
  day: string;
  service: string;
  checks: number;
  failures: number;
  latency_ms_total: number;
  last_checked_at: string;
  last_ok: number;
};

export type StatusIncidentRow = {
  id: number;
  service: string;
  started_at: string;
  resolved_at: string | null;
  detail: string;
};

export type StatusDayState = "up" | "partial" | "down" | "none";
export type StatusServiceState = "up" | "down" | "unknown";

export type StatusDay = { day: string; state: StatusDayState; uptimePct: number | null };

export type StatusService = {
  id: string;
  label: string;
  detail: string;
  state: StatusServiceState;
  uptimePct: number | null;
  avgLatencyMs: number | null;
  days: StatusDay[];
};

export type StatusIncident = {
  id: number;
  service: string;
  startedAt: string;
  resolvedAt: string | null;
  minutes: number;
  detail: string;
};

export type StatusReport = {
  overall: "operational" | "degraded" | "unknown";
  checkedAt: string | null;
  services: StatusService[];
  incidents: StatusIncident[];
};

/** The last `count` UTC days ending today, oldest first. */
export function statusDays(now: Date, count: number = STATUS_WINDOW_DAYS): string[] {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, index) =>
    new Date(end - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

function pct(checks: number, failures: number): number | null {
  if (checks <= 0) return null;
  return Math.round(((checks - failures) / checks) * 10_000) / 100;
}

function dayState(checks: number, failures: number): StatusDayState {
  if (checks <= 0) return "none";
  if (failures <= 0) return "up";
  return failures * 2 >= checks ? "down" : "partial";
}

function serviceLabel(id: string): string {
  return STATUS_SERVICES.find((service) => service.id === id)?.label ?? id;
}

export function buildStatusReport(
  rows: StatusDayRow[],
  incidents: StatusIncidentRow[],
  now: Date = new Date(),
): StatusReport {
  const days = statusDays(now);
  const byKey = new Map(rows.map((row) => [`${row.service}:${row.day}`, row]));
  const staleBefore = now.getTime() - STATUS_STALE_MINUTES * 60_000;
  let checkedAt: string | null = null;

  const services = STATUS_SERVICES.map((service): StatusService => {
    let checks = 0;
    let failures = 0;
    let latency = 0;
    let latest: StatusDayRow | null = null;
    const serviceDays = days.map((day): StatusDay => {
      const row = byKey.get(`${service.id}:${day}`);
      if (!row) return { day, state: "none", uptimePct: null };
      checks += row.checks;
      failures += row.failures;
      latency += row.latency_ms_total;
      if (!latest || row.last_checked_at > latest.last_checked_at) latest = row;
      return {
        day,
        state: dayState(row.checks, row.failures),
        uptimePct: pct(row.checks, row.failures),
      };
    });
    const last = latest as StatusDayRow | null;
    if (last && (!checkedAt || last.last_checked_at > checkedAt)) checkedAt = last.last_checked_at;
    const fresh = last !== null && Date.parse(last.last_checked_at) >= staleBefore;
    return {
      ...service,
      state: !fresh ? "unknown" : last.last_ok ? "up" : "down",
      uptimePct: pct(checks, failures),
      avgLatencyMs: checks > 0 ? Math.round(latency / checks) : null,
      days: serviceDays,
    };
  });

  const overall = services.some((service) => service.state === "down")
    ? "degraded"
    : services.every((service) => service.state === "up")
      ? "operational"
      : "unknown";

  return {
    overall,
    checkedAt,
    services,
    incidents: incidents.map((incident) => {
      const end = incident.resolved_at ? Date.parse(incident.resolved_at) : now.getTime();
      return {
        id: incident.id,
        service: serviceLabel(incident.service),
        startedAt: incident.started_at,
        resolvedAt: incident.resolved_at,
        minutes: Math.max(1, Math.round((end - Date.parse(incident.started_at)) / 60_000)),
        detail: incident.detail,
      };
    }),
  };
}

/** "45 minutes", "3 hours", "2 days": how long an incident lasted. */
export function statusDurationLabel(minutes: number): string {
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}
