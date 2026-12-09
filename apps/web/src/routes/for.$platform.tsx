import { cache } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PageContainer } from "@/components/page-container";
import { ArrowRight } from "lucide-react";
import { CATEGORIES, PLATFORM_LABEL, type Platform } from "@/types/registry";
import { search } from "@/data/search";
import { categoryLabels } from "@/lib/site";
import { ResourceCard } from "@/components/resource-card";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { HubHighlights, HubSignalStats } from "@/components/hub-highlights";
import { hubHighlights, hubStats, trustPosture } from "@/lib/hub-highlights";
import { trackEvent } from "@/lib/analytics";
import {
  platformHubBrowseAnalyticsData,
  platformHubBrowseAnalyticsEvent,
  platformHubBrowseDestination,
  platformHubNotFoundEgressAnalyticsData,
  platformHubNotFoundEgressAnalyticsEvent,
  platformHubNotFoundEgressDestination,
  platformHubSectionAnalyticsData,
  platformHubSectionAnalyticsEvent,
  platformHubSectionDestination,
} from "@/lib/directory-hub-cta-events";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { platformItemListJsonLd } from "@/lib/platform-itemlist-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";

const PLATFORM_IDS = new Set(Object.keys(PLATFORM_LABEL));

// Cached per render pass so head() and the component don't each re-run the search.
const platformEntries = cache((platform: string) => search({ platforms: [platform as Platform] }));

export const Route = createFileRoute("/for/$platform")({
  loader: ({ params }) => {
    if (!PLATFORM_IDS.has(params.platform)) throw notFound();
    return {};
  },
  head: async ({ params }) => {
    if (!PLATFORM_IDS.has(params.platform)) return { meta: [] };
    const label = PLATFORM_LABEL[params.platform as Platform];
    const { search } = await import("@/data/search");
    const entries = search({ platforms: [params.platform as Platform] });
    const url = absoluteUrl(`/for/${params.platform}`);
    const title = `Claude resources for ${label} — HeyClaude`;
    const description = `${entries.length} source-backed Claude resources that work with ${label}: MCP servers, agents, skills, hooks, commands, and rules, curated in HeyClaude.`;
    const ogImage = ogImageUrl({ title: `Claude for ${label}`, eyebrow: "Platform", description });
    const itemList = platformItemListJsonLd(label, description, entries, absoluteUrl);
    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Directory", item: absoluteUrl("/browse") },
      { name: "Platforms", item: absoluteUrl("/for") },
      { name: label, item: url },
    ]);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        // Thin platform hubs (fewer than 2 entries) are excluded from the sitemap and
        // noindexed, matching the policy already applied by the sibling routes
        // for.$platform.$category.tsx and tags.$tag.tsx.
        ...(entries.length < 2 ? [{ name: "robots", content: "noindex, follow" }] : []),
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(itemList) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
      ],
    };
  },
  component: PlatformPage,
  notFoundComponent: () => {
    const destination = platformHubNotFoundEgressDestination("platforms");
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="h-display-2 text-ink">Platform not found</h1>
        <p className="mt-3 text-sm text-ink-muted">That platform isn't tracked yet.</p>
        {destination ? (
          <Link
            to={destination.to}
            className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 font-medium text-background hover:opacity-90"
            onClick={() =>
              trackEvent(
                platformHubNotFoundEgressAnalyticsEvent(),
                platformHubNotFoundEgressAnalyticsData(),
              )
            }
          >
            All platforms <ArrowRight className="h-4 w-4" />
          </Link>
        ) : null}
      </div>
    );
  },
});

function PlatformPage() {
  const { platform } = Route.useParams();
  const label = PLATFORM_LABEL[platform as Platform] ?? platform;
  const all = platformEntries(platform);
  const sections = CATEGORIES.map((c) => ({
    category: c,
    entries: all.filter((e) => e.category === c.id).slice(0, 6),
  })).filter((s) => s.entries.length > 0);

  // Data-derived framing unique to this platform's catalog.
  const posture = trustPosture(all);
  const highlights = hubHighlights(all);
  const stats = hubStats(all);
  const categoryCount = new Set(all.map((e) => e.category)).size;

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Directory", to: "/browse" },
          { label: "Platforms", to: "/for" },
          { label },
        ]}
        home
      />
      <header className="mt-6 max-w-3xl">
        <div className="eyebrow">{all.length} compatible resources</div>
        <h1 className="mt-2 h-display-1 text-ink text-balance">Claude resources for {label}</h1>
        <p className="mt-4 text-pretty text-base text-ink-muted sm:text-lg">
          {all.length} source-backed Claude resources that work with{" "}
          <span className="text-ink">{label}</span>, spanning {categoryCount}{" "}
          {categoryCount === 1 ? "category" : "categories"} — curated and metadata-reviewed in
          HeyClaude.
          {posture.trusted > 0 ? <> {posture.pct}% sit in the trusted tier.</> : null}
        </p>
        <div className="mt-6">
          {(() => {
            const destination = platformHubBrowseDestination(platform);
            if (!destination) return null;
            return (
              <Link
                to={destination.to}
                search={destination.search}
                onClick={() =>
                  trackEvent(
                    platformHubBrowseAnalyticsEvent(),
                    platformHubBrowseAnalyticsData(platform, all.length),
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 font-medium text-background hover:opacity-90"
              >
                Browse &amp; filter all {label} resources <ArrowRight className="h-4 w-4" />
              </Link>
            );
          })()}
        </div>
      </header>

      <HubHighlights
        highlights={highlights}
        caption={`Standout ${label}-compatible resources, picked from their own metadata — trust tier, provenance, documentation, and recency.`}
      />

      <HubSignalStats
        stats={stats}
        total={all.length}
        surface="platform-hub"
        browseBase={{ platform }}
      />

      {sections.map((section, rowIndex) => (
        <section key={section.category.id} className="mt-12">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-display-2 text-ink">
              {categoryLabels[section.category.id] ?? section.category.label}
            </h2>
            {(() => {
              const destination = platformHubSectionDestination(platform, section.category.id);
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  params={destination.params}
                  onClick={() =>
                    trackEvent(
                      platformHubSectionAnalyticsEvent(),
                      platformHubSectionAnalyticsData(
                        platform,
                        section.category.id,
                        section.entries.length,
                        rowIndex,
                        sections.length,
                      ),
                    )
                  }
                  className="story-link text-sm font-medium text-ink"
                >
                  All {categoryLabels[section.category.id] ?? section.category.label} for {label} →
                </Link>
              );
            })()}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {section.entries.map((e) => (
              <ResourceCard
                key={`${e.category}/${e.slug}`}
                entry={e}
                variant="grid"
                analyticsSurface="platform-hub"
              />
            ))}
          </div>
        </section>
      ))}

      <NewsletterInline
        variant="quiet"
        title={`New ${label} resources, weekly`}
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={`platform:${platform}`}
        className="mt-14"
      />
    </PageContainer>
  );
}
