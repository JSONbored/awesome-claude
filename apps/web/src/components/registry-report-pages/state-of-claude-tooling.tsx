import { Link, useLoaderData } from "@tanstack/react-router";
import { GitBranch, ShieldCheck, Layers, Boxes, CalendarClock } from "lucide-react";
import type { ClaudeToolingReport } from "@/data/report-pages";
import { CATEGORIES } from "@/types/registry";
import { reportExportUrl } from "@/lib/data-reports";
import { pctOf } from "@/lib/pct-of-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl, OG_WIDTH, OG_HEIGHT } from "@/lib/og-image";
import { stringifyJsonLd } from "@/lib/json-ld";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { NewsletterInline } from "@/components/newsletter-inline";
import { ReportDownloads } from "@/components/report-downloads";
import { trackEvent } from "@/lib/analytics";
import {
  insightsPageEntryDestination,
  stateReportEntryAnalyticsData,
  stateReportEntryAnalyticsEvent,
} from "@/lib/insights-page-entry-cta-events";
import {
  stateReportCategoryBrowseAnalyticsData,
  stateReportCategoryBrowseAnalyticsEvent,
  stateReportCiteAnalyticsData,
  stateReportCiteAnalyticsEvent,
  stateReportDistRowAnalyticsData,
  stateReportDistRowAnalyticsEvent,
  stateReportEgressAnalyticsData,
  stateReportEgressAnalyticsEvent,
  stateReportEgressRouteDestination,
  stateReportStatAnalyticsData,
  stateReportStatAnalyticsEvent,
  stateReportStatDestination,
  type StateReportEgressDestination,
} from "@/lib/state-report-page-cta-events";
import { DataSection, DataStat, DistTable, type DistRow } from "@/components/data-report";

const REPORT_ID = "claude-tooling" as const;

function trackStateReportEgress(destination: StateReportEgressDestination) {
  trackEvent(
    stateReportEgressAnalyticsEvent(),
    stateReportEgressAnalyticsData(REPORT_ID, destination),
  );
}

function trackStateReportCite() {
  trackEvent(stateReportCiteAnalyticsEvent(), stateReportCiteAnalyticsData(REPORT_ID));
}

function trackDistRow(dimension: string, row: DistRow, rowIndex: number, rowCount: number) {
  if (!row.rowKey) return;
  trackEvent(
    stateReportDistRowAnalyticsEvent(),
    stateReportDistRowAnalyticsData(REPORT_ID, dimension, row.rowKey, rowIndex, rowCount),
  );
}

function trackStat(statKey: string) {
  const destination = stateReportStatDestination(REPORT_ID, statKey);
  if (!destination) return;
  trackEvent(
    stateReportStatAnalyticsEvent(),
    stateReportStatAnalyticsData(REPORT_ID, statKey, destination.destination),
  );
}

const PATH = "/state-of-claude-tooling";
const TITLE = "State of Claude Tooling";
const PAGE_TITLE = `${TITLE} — HeyClaude`;
const DESCRIPTION =
  "A data report on the Claude and AI agent tooling ecosystem: total resources, per-category counts, trust-level distribution, source provenance, and platform coverage across the HeyClaude registry.";

export function reportHead({ asOf, total }: ClaudeToolingReport) {
  const url = absoluteUrl(PATH);
  const ogImage = ogImageUrl({
    eyebrow: "Data report",
    title: TITLE,
    description: `${total} resources across ${CATEGORIES.length} categories`,
  });
  const dataset = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: TITLE,
    description: DESCRIPTION,
    url,
    keywords: ["Claude", "Claude Code", "MCP", "AI agents", "Agent skills", "developer tooling"],
    license: "https://creativecommons.org/licenses/by/4.0/",
    isAccessibleForFree: true,
    dateModified: asOf,
    creator: {
      "@type": "Organization",
      name: "HeyClaude",
      url: absoluteUrl("/"),
    },
    variableMeasured: [
      "Total resources",
      "Resources per category",
      "Trust-level distribution",
      "Source provenance distribution",
      "Platform coverage",
      "Install-method distribution",
      "Safety and privacy notes coverage",
    ],
    distribution: [
      {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: reportExportUrl("claude-tooling", "json"),
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/csv",
        contentUrl: reportExportUrl("claude-tooling", "csv"),
      },
    ],
  };
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "HeyClaude", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: TITLE, item: url },
    ],
  };
  return {
    meta: [
      { title: PAGE_TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { property: "og:title", content: PAGE_TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: url },
      { property: "og:image", content: ogImage },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: String(OG_WIDTH) },
      { property: "og:image:height", content: String(OG_HEIGHT) },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: PAGE_TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: ogImage },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      { type: "application/ld+json", children: stringifyJsonLd(dataset) },
      { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
    ],
  };
}

export function StateOfClaudeToolingPage() {
  const report: ClaudeToolingReport = useLoaderData({ from: PATH });
  const { total } = report;
  const asOfLabel = new Date(`${report.asOf}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Data report"
        title="State of Claude Tooling"
        description="A snapshot of the Claude and AI agent tooling ecosystem, derived directly from the HeyClaude registry. Every number below is computed from the live, source-backed catalog — no estimates, no projections."
      />
      <p className="mt-2 text-xs text-ink-subtle">Data as of {asOfLabel} (UTC).</p>

      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border stagger-children sm:grid-cols-4">
        {(
          [
            {
              key: "total",
              icon: Boxes,
              label: "Total resources",
              value: total,
              hint: "across the registry",
            },
            {
              key: "categories",
              icon: Layers,
              label: "Categories tracked",
              value: CATEGORIES.length,
              hint: "agents to statuslines",
            },
            {
              key: "source-backed",
              icon: GitBranch,
              label: "Source-backed",
              value: report.sourceBacked,
              hint: `${pctOf(report.sourceBacked, total)}% of total`,
            },
            {
              key: "privacy-notes",
              icon: ShieldCheck,
              label: "Privacy notes",
              value: report.withPrivacyNotes,
              hint: `${pctOf(report.withPrivacyNotes, total)}% of total`,
            },
          ] as const
        ).map((stat) => {
          const destination = stateReportStatDestination(REPORT_ID, stat.key);
          return (
            <DataStat
              key={stat.key}
              icon={stat.icon}
              label={stat.label}
              value={stat.value}
              hint={stat.hint}
              to={destination?.to}
              search={destination?.search}
              onNavigate={() => trackStat(stat.key)}
            />
          );
        })}
      </div>

      <DataSection
        title="Resources by category"
        help="How the catalog breaks down across the ten tracked categories."
      >
        <DistTable
          rows={report.categories}
          onRowClick={(row, rowIndex) => {
            if (!row.rowKey) return;
            trackEvent(
              stateReportCategoryBrowseAnalyticsEvent(),
              stateReportCategoryBrowseAnalyticsData(
                REPORT_ID,
                row.rowKey,
                row.count,
                rowIndex,
                report.categories.length,
              ),
            );
          }}
        />
      </DataSection>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="h-display-2 text-ink text-balance">Trust-level distribution</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Every entry carries a trust signal you can verify yourself.{" "}
            {(() => {
              const destination = stateReportEgressRouteDestination("quality");
              if (!destination) return "See how we score.";
              return (
                <Link
                  to={destination.to}
                  onClick={() => trackStateReportEgress("quality")}
                  className="text-ink underline-offset-2 hover:underline"
                >
                  See how we score.
                </Link>
              );
            })()}
          </p>
          <div className="mt-4">
            <DistTable
              rows={report.trust}
              onRowClick={(row, rowIndex) =>
                trackDistRow("trust-level", row, rowIndex, report.trust.length)
              }
            />
          </div>
        </div>
        <div>
          <h2 className="h-display-2 text-ink text-balance">Source provenance</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Where each listing's identity comes from — repo, package registry, or first-party docs.
          </p>
          <div className="mt-4">
            <DistTable
              rows={report.source}
              onRowClick={(row, rowIndex) =>
                trackDistRow("source-provenance", row, rowIndex, report.source.length)
              }
            />
          </div>
        </div>
      </div>

      <DataSection
        title="Platform coverage"
        help="How many resources declare compatibility with each harness. Entries can support more than one, so percentages do not sum to 100%."
      >
        <DistTable
          rows={report.platforms}
          onRowClick={(row, rowIndex) =>
            trackDistRow("platform-coverage", row, rowIndex, report.platforms.length)
          }
        />
      </DataSection>

      <DataSection
        title="Install methods"
        help={`How the ${report.installTotal} package-installable resources are delivered, by install command. File and config drop-ins (agents, rules, skills, and the like) install by copying into your project rather than a package manager, so they are excluded here.`}
      >
        <DistTable
          rows={report.install}
          onRowClick={(row, rowIndex) =>
            trackDistRow("install-methods", row, rowIndex, report.install.length)
          }
        />
      </DataSection>

      <DataSection
        title="Safety & privacy coverage"
        help="Share of the catalog carrying reviewer-checked safety and privacy notes — the execution/permissions and data-handling metadata that sets HeyClaude apart. Percentages are of the full catalog; entries can carry both."
      >
        <DistTable
          rows={report.notes}
          onRowClick={(row, rowIndex) =>
            trackDistRow("notes-coverage", row, rowIndex, report.notes.length)
          }
        />
      </DataSection>

      <ReportDownloads exportSlug="claude-tooling" />

      <section className="mt-12">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-ink-muted" aria-hidden />
          <h2 className="h-display-2 text-ink text-balance">Recent additions</h2>
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          The ten most recently dated entries in the registry snapshot.
        </p>
        <ol className="mt-4 overflow-hidden rounded-xl border border-border bg-surface">
          {report.recent.map((e, rowIndex) => (
            <li
              key={`${e.category}/${e.slug}`}
              className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 last:border-0"
            >
              {(() => {
                const destination = insightsPageEntryDestination(e.category, e.slug);
                if (!destination) {
                  return (
                    <span className="min-w-0 truncate text-sm font-medium text-ink">{e.title}</span>
                  );
                }
                return (
                  <Link
                    to={destination.to}
                    params={destination.params}
                    onClick={() =>
                      trackEvent(
                        stateReportEntryAnalyticsEvent(),
                        stateReportEntryAnalyticsData(
                          e.category,
                          e.slug,
                          "claude-tooling",
                          rowIndex,
                          report.recent.length,
                        ),
                      )
                    }
                    className="min-w-0 truncate text-sm font-medium text-ink hover:underline"
                  >
                    {e.title}
                  </Link>
                );
              })()}
              <div className="flex shrink-0 items-center gap-3">
                <span className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
                  {e.category}
                </span>
                <span className="font-mono text-xs text-ink-subtle">
                  {String(e.dateAdded).slice(0, 10)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12 rounded-xl border border-border bg-surface p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Methodology &amp; citation</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          All figures are computed at build time from the HeyClaude registry — a curated,
          source-backed directory of Claude and AI agent resources. Counts reflect the snapshot
          dated {asOfLabel}. Trust levels and source provenance are assigned during maintainer
          review; platform coverage is derived from each entry's declared harness compatibility.
        </p>
        <p className="mt-3 max-w-2xl text-sm text-ink-muted">
          Citing this report? Link to{" "}
          <a
            href={absoluteUrl(PATH)}
            onClick={() => trackStateReportCite()}
            className="text-ink underline-offset-2 hover:underline"
          >
            heyclau.de/state-of-claude-tooling
          </a>{" "}
          and reference the data-as-of date. Browse the underlying catalog on the{" "}
          {(() => {
            const destination = stateReportEgressRouteDestination("browse");
            if (!destination) return "directory";
            return (
              <Link
                to={destination.to}
                onClick={() => trackStateReportEgress("browse")}
                className="text-ink underline-offset-2 hover:underline"
              >
                directory
              </Link>
            );
          })()}{" "}
          or review the{" "}
          {(() => {
            const destination = stateReportEgressRouteDestination("quality");
            if (!destination) return "quality methodology";
            return (
              <Link
                to={destination.to}
                onClick={() => trackStateReportEgress("quality")}
                className="text-ink underline-offset-2 hover:underline"
              >
                quality methodology
              </Link>
            );
          })()}
          .
        </p>
      </section>

      <div className="mt-12">
        <NewsletterInline
          variant="quiet"
          title="Track the ecosystem"
          description="A weekly digest of new resources, coverage shifts, and what landed in the registry."
          source="state-of-claude-tooling"
        />
      </div>
    </PageContainer>
  );
}
