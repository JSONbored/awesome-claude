import { Link, useLoaderData } from "@tanstack/react-router";
import { Boxes, ShieldCheck, Eye, KeyRound, PackageCheck } from "lucide-react";

import type { McpSecurityReport } from "@/data/report-pages";
import { buildReportDataset } from "@/lib/data-reports";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl, OG_WIDTH, OG_HEIGHT } from "@/lib/og-image";
import { stringifyJsonLd } from "@/lib/json-ld";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { NewsletterInline } from "@/components/newsletter-inline";
import { ReportDownloads } from "@/components/report-downloads";
import { DataSection, DataStat, DistTable, pctOf, type DistRow } from "@/components/data-report";
import { trackEvent } from "@/lib/analytics";
import {
  mcpSecurityReportCategoryBrowseAnalyticsData,
  mcpSecurityReportCategoryBrowseAnalyticsEvent,
  mcpSecurityReportCiteAnalyticsData,
  mcpSecurityReportCiteAnalyticsEvent,
  mcpSecurityReportDistRowAnalyticsData,
  mcpSecurityReportDistRowAnalyticsEvent,
  mcpSecurityReportEgressAnalyticsData,
  mcpSecurityReportEgressAnalyticsEvent,
  mcpSecurityReportRouteDestination,
  mcpSecurityReportStatAnalyticsData,
  mcpSecurityReportStatAnalyticsEvent,
  mcpSecurityReportStatDestination,
  type McpSecurityReportEgressDestination,
} from "@/lib/mcp-security-report-page-cta-events";

function trackMcpSecurityReportEgress(destination: McpSecurityReportEgressDestination) {
  trackEvent(
    mcpSecurityReportEgressAnalyticsEvent(),
    mcpSecurityReportEgressAnalyticsData(destination),
  );
}

function trackDistRow(dimension: string, row: DistRow, rowIndex: number, rowCount: number) {
  if (!row.rowKey) return;
  trackEvent(
    mcpSecurityReportDistRowAnalyticsEvent(),
    mcpSecurityReportDistRowAnalyticsData(dimension, row.rowKey, rowIndex, rowCount),
  );
}

function trackStat(statKey: string, destination: "browse" | "quality" = "browse") {
  trackEvent(
    mcpSecurityReportStatAnalyticsEvent(),
    mcpSecurityReportStatAnalyticsData(statKey, destination),
  );
}

export function reportHead({ model, total }: McpSecurityReport) {
  const url = absoluteUrl(model.slug);
  const pageTitle = `${model.title} — HeyClaude`;
  const ogImage = ogImageUrl({
    eyebrow: "Data report",
    title: "MCP Security & Privacy",
    description: `Auth, network exposure & supply-chain across ${total} MCP servers`,
  });
  const dataset = buildReportDataset(model);
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "HeyClaude", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: model.title, item: url },
    ],
  };
  return {
    meta: [
      { title: pageTitle },
      { name: "description", content: model.description },
      { property: "og:type", content: "article" },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: model.description },
      { property: "og:url", content: url },
      { property: "og:image", content: ogImage },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: String(OG_WIDTH) },
      { property: "og:image:height", content: String(OG_HEIGHT) },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: model.description },
      { name: "twitter:image", content: ogImage },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      { type: "application/ld+json", children: stringifyJsonLd(dataset) },
      { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
    ],
  };
}

export function McpSecurityReportPage() {
  const report: McpSecurityReport = useLoaderData({ from: "/mcp-security-report" });
  const { model, total } = report;
  const asOfLabel = new Date(`${model.asOf}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Data report"
        title="MCP Server Security & Privacy Report"
        description="How Model Context Protocol servers for Claude handle credentials, network exposure, and supply-chain trust — quantified across the HeyClaude registry. MCP servers run with real permissions and reach real data, so these signals matter before you install."
      />
      <p className="mt-2 text-xs text-ink-subtle">Data as of {asOfLabel} (UTC).</p>

      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border stagger-children sm:grid-cols-4">
        {(
          [
            {
              icon: Boxes,
              label: "MCP servers",
              value: total,
              hint: "analyzed",
              statId: "total" as const,
            },
            {
              icon: ShieldCheck,
              label: "Safety notes",
              value: report.safetyNotes,
              hint: `${pctOf(report.safetyNotes, total)}% of total`,
              statId: "safety-notes" as const,
            },
            {
              icon: Eye,
              label: "Privacy notes",
              value: report.privacyNotes,
              hint: `${pctOf(report.privacyNotes, total)}% of total`,
              statId: "privacy-notes" as const,
            },
            {
              icon: PackageCheck,
              label: "Verified package",
              value: report.packageVerified,
              hint: `${pctOf(report.packageVerified, total)}% of total`,
              statId: "verified-package" as const,
            },
          ] as const
        ).map((stat) => {
          const destination = mcpSecurityReportStatDestination(stat.statId);
          if (!destination) return null;
          return (
            <DataStat
              key={stat.statId}
              icon={stat.icon}
              label={stat.label}
              value={stat.value}
              hint={stat.hint}
              to={destination.to}
              search={destination.search}
              onNavigate={() => trackStat(stat.statId)}
            />
          );
        })}
      </div>

      <DataSection
        title="Authentication methods"
        help="The strongest credential each server declares it needs, inferred from its prerequisites and notes. Servers may support more than one; the strongest identity (OAuth › API key › token) is counted."
      >
        <DistTable
          rows={report.auth}
          onRowClick={(row, rowIndex) => trackDistRow("auth", row, rowIndex, report.auth.length)}
        />
      </DataSection>

      <DataSection
        title="Network exposure"
        help="Local (stdio) servers run as a process on your machine; hosted (HTTP/SSE) servers send your requests to a remote endpoint. Remote servers widen the trust boundary — review what they receive."
      >
        <DistTable
          rows={report.hosting}
          onRowClick={(row, rowIndex) =>
            trackDistRow("hosting", row, rowIndex, report.hosting.length)
          }
        />
      </DataSection>

      <DataSection
        title="Supply-chain verification"
        help="Servers whose package was verified by a maintainer, and those shipping a checksummed downloadable artifact. Both are signals that what you install matches what was reviewed."
      >
        <DistTable
          rows={report.supply}
          onRowClick={(row, rowIndex) =>
            trackDistRow("supply-chain", row, rowIndex, report.supply.length)
          }
        />
      </DataSection>

      <DataSection
        title="Documentation coverage"
        help="Share of MCP servers carrying the metadata you need for a safe rollout — declared prerequisites, reviewer-checked safety and privacy notes, and troubleshooting guidance."
      >
        <DistTable
          rows={report.docs}
          onRowClick={(row, rowIndex) => trackDistRow("docs", row, rowIndex, report.docs.length)}
        />
      </DataSection>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="h-display-2 text-ink text-balance">Safety &amp; privacy notes</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Reviewer-checked notes on execution, permissions, and data handling — the metadata that
            sets HeyClaude apart. Counts are of all {total} servers; entries can carry both.
          </p>
          <div className="mt-4">
            <DistTable
              rows={report.notes}
              onRowClick={(row, rowIndex) =>
                trackDistRow("notes", row, rowIndex, report.notes.length)
              }
            />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-ink-muted" aria-hidden />
            <h2 className="font-display text-xl font-semibold text-ink">Before you install</h2>
          </div>
          <ul className="mt-3 space-y-2 text-sm text-ink-muted">
            <li>
              Scope credentials to the minimum the task needs; prefer OAuth or read-only keys.
            </li>
            <li>For hosted servers, confirm what data leaves your machine and where it lands.</li>
            <li>Prefer verified packages and checksummed artifacts over unpinned installs.</li>
            <li>
              Read the{" "}
              {(() => {
                const destination = mcpSecurityReportRouteDestination("threat-model-guide");
                if (!destination || !("params" in destination)) return "MCP threat-model guide";
                return (
                  <Link
                    to={destination.to}
                    params={destination.params}
                    onClick={() => trackMcpSecurityReportEgress("threat-model-guide")}
                    className="text-ink underline-offset-2 hover:underline"
                  >
                    MCP threat-model guide
                  </Link>
                );
              })()}{" "}
              before a team rollout.
            </li>
          </ul>
        </div>
      </div>

      <ReportDownloads exportSlug={model.exportSlug} />

      <section className="mt-12 rounded-xl border border-border bg-surface p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Methodology &amp; citation</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Figures are computed at build time from the {total} MCP servers in the HeyClaude registry,
          snapshot dated {asOfLabel}. Authentication method is inferred from each server's declared
          prerequisites and reviewer notes (a heuristic, not a security audit); network exposure is
          derived from the declared transport. Safety and privacy notes are assigned during
          maintainer review.
        </p>
        <p className="mt-3 max-w-2xl text-sm text-ink-muted">
          Citing this report? Link to{" "}
          <a
            href={absoluteUrl(model.slug)}
            onClick={() =>
              trackEvent(
                mcpSecurityReportCiteAnalyticsEvent(),
                mcpSecurityReportCiteAnalyticsData(),
              )
            }
            className="text-ink underline-offset-2 hover:underline"
          >
            heyclau.de/mcp-security-report
          </a>{" "}
          with the data-as-of date. See also the{" "}
          {(() => {
            const destination = mcpSecurityReportRouteDestination("state-of-mcp-servers");
            if (!destination || "params" in destination) return "State of MCP Servers";
            return (
              <Link
                to={destination.to}
                onClick={() => trackMcpSecurityReportEgress("state-of-mcp-servers")}
                className="text-ink underline-offset-2 hover:underline"
              >
                State of MCP Servers
              </Link>
            );
          })()}{" "}
          report. Browse all{" "}
          {(() => {
            const destination = mcpSecurityReportRouteDestination("mcp-category");
            if (!destination || !("params" in destination)) return "MCP servers";
            return (
              <Link
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    mcpSecurityReportCategoryBrowseAnalyticsEvent(),
                    mcpSecurityReportCategoryBrowseAnalyticsData(total),
                  )
                }
                className="text-ink underline-offset-2 hover:underline"
              >
                MCP servers
              </Link>
            );
          })()}
          .
        </p>
      </section>

      <div className="mt-12">
        <NewsletterInline
          variant="quiet"
          title="Track MCP security"
          description="A weekly digest of new servers, coverage shifts, and what landed in the registry."
          source="mcp-security-report"
        />
      </div>
    </PageContainer>
  );
}
