import { Link, useLoaderData } from "@tanstack/react-router";
import type { ElementType } from "react";
import { Bot, ShieldCheck, GitBranch, Zap, CalendarClock } from "lucide-react";

import { buildReportDataset, type ReportModel } from "@/lib/data-reports";
import { statHint } from "@/lib/report-stat-hint-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl, OG_WIDTH, OG_HEIGHT } from "@/lib/og-image";
import { stringifyJsonLd } from "@/lib/json-ld";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { NewsletterInline } from "@/components/newsletter-inline";
import { ReportDownloads } from "@/components/report-downloads";
import { DataSection, DataStat, DistTable } from "@/components/data-report";
import { withReportDimensionDrilldown } from "@/lib/data-report-drilldown-lib";
import { trackEvent } from "@/lib/analytics";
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

const REPORT_ID = "ai-agents" as const;
const REPORT_CATEGORY = "agents";

function trackStateReportEgress(destination: StateReportEgressDestination) {
  trackEvent(
    stateReportEgressAnalyticsEvent(),
    stateReportEgressAnalyticsData(REPORT_ID, destination),
  );
}

function trackStateReportCite() {
  trackEvent(stateReportCiteAnalyticsEvent(), stateReportCiteAnalyticsData(REPORT_ID));
}

function trackStat(statKey: string) {
  const destination = stateReportStatDestination(REPORT_ID, statKey);
  if (!destination) return;
  trackEvent(
    stateReportStatAnalyticsEvent(),
    stateReportStatAnalyticsData(REPORT_ID, statKey, destination.destination),
  );
}

const STAT_ICON: Record<string, ElementType> = {
  total: Bot,
  documented: ShieldCheck,
  "source-backed": GitBranch,
  ready: Zap,
};

export function reportHead(model: ReportModel) {
  const url = absoluteUrl(model.slug);
  const pageTitle = `${model.title} — HeyClaude`;
  const ogImage = ogImageUrl({
    eyebrow: "Data report",
    title: model.title,
    description: `${model.total} AI agents by use case, disclosure & setup`,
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

export function StateOfAiAgentsPage() {
  const model: ReportModel = useLoaderData({ from: "/state-of-ai-agents" });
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
        title={model.title}
        description="A snapshot of the AI agents ecosystem, derived directly from the HeyClaude registry. Agents act with real autonomy for Claude and coding workflows — this report covers what they take on, how consistently they disclose their safety and privacy behavior, and what they need to run."
      />
      <p className="mt-2 text-xs text-ink-subtle">Data as of {asOfLabel} (UTC).</p>

      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border stagger-children sm:grid-cols-4">
        {model.stats.map((stat) => {
          const destination = stateReportStatDestination(REPORT_ID, stat.key);
          return (
            <DataStat
              key={stat.key}
              icon={STAT_ICON[stat.key] ?? Bot}
              label={stat.label}
              value={stat.value}
              hint={statHint(stat)}
              to={destination?.to}
              search={destination?.search}
              onNavigate={() => trackStat(stat.key)}
            />
          );
        })}
      </div>

      {model.dimensions.map((dimension) => {
        const rows = withReportDimensionDrilldown(dimension.key, dimension.rows, REPORT_CATEGORY);
        return (
          <DataSection key={dimension.key} title={dimension.title} help={dimension.help}>
            <DistTable
              rows={rows}
              onRowClick={(row, rowIndex) => {
                if (!row.rowKey) return;
                trackEvent(
                  stateReportDistRowAnalyticsEvent(),
                  stateReportDistRowAnalyticsData(
                    REPORT_ID,
                    dimension.key,
                    row.rowKey,
                    rowIndex,
                    rows.length,
                  ),
                );
              }}
            />
          </DataSection>
        );
      })}

      <ReportDownloads exportSlug={model.exportSlug} />

      <section className="mt-12 rounded-xl border border-border bg-surface p-6">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-ink-muted" aria-hidden />
          <h2 className="font-display text-xl font-semibold text-ink">
            Methodology &amp; citation
          </h2>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Figures are computed at build time from the {model.total} agents in the HeyClaude
          registry, snapshot dated {asOfLabel}. Use cases come from registry tags (mechanism tags
          such as “agents” are excluded); safety and privacy disclosure reflects whether each agent
          documents that behavior; setup prerequisites and source provenance are recorded during
          registry review.
        </p>
        <p className="mt-3 max-w-2xl text-sm text-ink-muted">
          Citing this report? Link to{" "}
          <a
            href={absoluteUrl(model.slug)}
            onClick={() => trackStateReportCite()}
            className="text-ink underline-offset-2 hover:underline"
          >
            heyclau.de/state-of-ai-agents
          </a>{" "}
          with the data-as-of date. See also the{" "}
          {(() => {
            const destination = stateReportEgressRouteDestination("agent-skills");
            if (!destination) return "State of Agent Skills";
            return (
              <Link
                to={destination.to}
                onClick={() => trackStateReportEgress("agent-skills")}
                className="text-ink underline-offset-2 hover:underline"
              >
                State of Agent Skills
              </Link>
            );
          })()}{" "}
          and the broader{" "}
          {(() => {
            const destination = stateReportEgressRouteDestination("claude-tooling");
            if (!destination) return "State of Claude Tooling";
            return (
              <Link
                to={destination.to}
                onClick={() => trackStateReportEgress("claude-tooling")}
                className="text-ink underline-offset-2 hover:underline"
              >
                State of Claude Tooling
              </Link>
            );
          })()}
          . Browse all{" "}
          {(() => {
            const destination = stateReportEgressRouteDestination("category", "agents");
            if (!destination || !("params" in destination)) return "agents";
            return (
              <Link
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    stateReportCategoryBrowseAnalyticsEvent(),
                    stateReportCategoryBrowseAnalyticsData(REPORT_ID, "agents", model.total, 0, 1),
                  )
                }
                className="text-ink underline-offset-2 hover:underline"
              >
                agents
              </Link>
            );
          })()}
          .
        </p>
      </section>

      <div className="mt-12">
        <NewsletterInline
          variant="quiet"
          title="Track the Claude Code ecosystem"
          description="A weekly digest of new agents, skills, and MCP servers as they land in the registry."
          source="state-of-ai-agents"
        />
      </div>
    </PageContainer>
  );
}
