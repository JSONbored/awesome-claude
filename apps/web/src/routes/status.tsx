import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { cn } from "@/lib/utils";
import {
  STATUS_PROBE_INTERVAL_MINUTES,
  STATUS_WINDOW_DAYS,
  statusDurationLabel,
  type StatusDay,
  type StatusReport,
  type StatusService,
} from "@/lib/status-lib";

const loadStatus = createServerFn({ method: "GET" }).handler(async (): Promise<StatusReport> => {
  const { loadStatusReport } = await import("@/lib/status.server");
  return loadStatusReport();
});

const DESCRIPTION =
  "Live status and 90-day uptime of the HeyClaude website, registry API, MCP server, feeds and npm package.";

export const Route = createFileRoute("/status")({
  loader: () => loadStatus(),
  head: () => ({
    meta: [
      { title: "Status — HeyClaude" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "HeyClaude status" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/status") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/status") }],
    scripts: [breadcrumbScript([{ name: "Status", path: "/status" }])],
  }),
  component: StatusPage,
});

const OVERALL = {
  operational: { label: "All systems operational", tone: "text-trust-trusted" },
  degraded: { label: "Some systems are having problems", tone: "text-trust-blocked" },
  unknown: { label: "Waiting for a recent check", tone: "text-ink-muted" },
} as const;

const SERVICE_STATE = {
  up: { label: "Operational", tone: "text-trust-trusted" },
  down: { label: "Down", tone: "text-trust-blocked" },
  unknown: { label: "No recent check", tone: "text-ink-muted" },
} as const;

const DAY_TONE: Record<StatusDay["state"], string> = {
  up: "bg-trust-trusted",
  partial: "bg-trust-review",
  down: "bg-trust-blocked",
  none: "bg-border",
};

const REFRESH_MS = 60_000;

const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

function utc(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? iso : `${DATE_TIME.format(time)} UTC`;
}

function dayTitle(day: StatusDay) {
  if (day.uptimePct === null) return `${day.day}: no checks`;
  return `${day.day}: ${day.uptimePct}% of checks passed`;
}

function StatusPage() {
  const loaded: StatusReport = Route.useLoaderData();
  // The page is prerendered without D1, so the browser reads the report on mount, and again each minute while open.
  const [report, setReport] = useState(loaded);
  const [read, setRead] = useState(loaded.checkedAt !== null);
  useEffect(() => {
    let current = true;
    const refresh = () =>
      loadStatus()
        .then((next) => {
          if (current) setReport(next);
        })
        .catch(() => undefined)
        .finally(() => {
          if (current) setRead(true);
        });
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, []);
  const overall = OVERALL[report.overall];

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Status"
        title="HeyClaude status"
        description={`Each service is checked about every ${STATUS_PROBE_INTERVAL_MINUTES} minutes from outside our hosting provider. Times are UTC.`}
      />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-5">
        <div
          className={cn(
            "flex items-center gap-2.5 font-display text-lg font-semibold",
            overall.tone,
          )}
        >
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-current" />
          <span className="text-ink">{overall.label}</span>
        </div>
        <div className="text-xs text-ink-muted">
          {report.checkedAt
            ? `Last check ${utc(report.checkedAt)}`
            : read
              ? "No checks recorded yet"
              : "Reading the latest checks"}
        </div>
      </div>

      <section className="mt-6 divide-y divide-border rounded-xl border border-border bg-surface">
        {report.services.map((service) => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold tracking-tight text-ink">Incidents</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Outages in the last {STATUS_WINDOW_DAYS} days. An incident opens when a service fails a
          check and its retry, and closes at the next check that passes.
        </p>
        {report.incidents.length === 0 ? (
          <p className="mt-4 rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
            No incidents recorded.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {report.incidents.map((incident) => (
              <li key={incident.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-4">
                <span className="font-medium text-ink">{incident.service}</span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    incident.resolvedAt ? "text-ink-muted" : "text-trust-blocked",
                  )}
                >
                  {incident.resolvedAt ? "Resolved" : "Ongoing"}
                </span>
                <span className="text-sm text-ink-muted">
                  {utc(incident.startedAt)} · {statusDurationLabel(incident.minutes)}
                  {incident.detail ? ` · ${incident.detail}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageContainer>
  );
}

function ServiceRow({ service }: { service: StatusService }) {
  const state = SERVICE_STATE[service.state];
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <span className="font-display text-base font-semibold text-ink">{service.label}</span>
          <span className="ml-2 text-xs text-ink-muted">{service.detail}</span>
        </div>
        <div className={cn("flex items-center gap-1.5 text-sm font-medium", state.tone)}>
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
          {state.label}
        </div>
      </div>
      <div
        className="mt-3 flex h-8 items-stretch gap-px"
        role="img"
        aria-label={
          service.uptimePct === null
            ? `${service.label}: no checks in the last ${STATUS_WINDOW_DAYS} days`
            : `${service.label}: ${service.uptimePct}% of checks passed in the last ${STATUS_WINDOW_DAYS} days`
        }
      >
        {service.days.map((day) => (
          <span
            key={day.day}
            title={dayTitle(day)}
            className={cn("min-w-0 flex-1 rounded-[2px]", DAY_TONE[day.state])}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-muted">
        <span>{STATUS_WINDOW_DAYS} days ago</span>
        <span>
          {service.uptimePct === null
            ? "No checks yet"
            : `${service.uptimePct}% uptime${service.avgLatencyMs === null ? "" : ` · ${service.avgLatencyMs} ms average`}`}
        </span>
        <span>Today</span>
      </div>
    </div>
  );
}
