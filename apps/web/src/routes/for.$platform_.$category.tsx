import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PageContainer } from "@/components/page-container";
import { ArrowRight } from "lucide-react";
import type { PlatformCategoryData } from "@/data/platform-pages";
import { ResourceCard } from "@/components/resource-card";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { HubHighlights, HubSignalStats } from "@/components/hub-highlights";
import { trackEvent } from "@/lib/analytics";
import { openAsDocument } from "@/lib/directory-navigation";
import {
  platformCategoryBrowseAnalyticsData,
  platformCategoryBrowseAnalyticsEvent,
  platformCategoryBrowseDestination,
  platformCategoryCategoryAnalyticsData,
  platformCategoryCategoryAnalyticsEvent,
  platformCategoryCategoryDestination,
  platformCategoryNotFoundEgressAnalyticsData,
  platformCategoryNotFoundEgressAnalyticsEvent,
  platformCategoryNotFoundEgressDestination,
  platformCategoryPlatformAnalyticsData,
  platformCategoryPlatformAnalyticsEvent,
  platformCategoryPlatformDestination,
} from "@/lib/directory-hub-cta-events";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";

// The underscore keeps this page out of the platform's own one, which has no place for it
// and showed its own content under this page's title.
export const Route = createFileRoute("/for/$platform_/$category")({
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: async ({ params, location }) => {
    openAsDocument(location);
    const { platformCategoryPage } = await import("@/data/platform-pages");
    // Never generate a page for an empty (platform × category) intersection.
    const page = platformCategoryPage(params.platform, params.category);
    if (!page) throw notFound();
    return page;
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return { meta: [] };
    const { platformLabel: pLabel, categoryLabel: cLabel, description, total } = loaderData;
    const url = absoluteUrl(`/for/${params.platform}/${params.category}`);
    const title = `Claude ${cLabel} for ${pLabel} — HeyClaude`;
    const ogImage = ogImageUrl({ title: `${cLabel} for ${pLabel}`, eyebrow: pLabel, description });
    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Directory", item: absoluteUrl("/browse") },
      { name: "Platforms", item: absoluteUrl("/for") },
      { name: pLabel, item: absoluteUrl(`/for/${params.platform}`) },
      { name: cLabel, item: url },
    ]);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage),
        // Single-entry intersections render (linked from the platform hub) but stay out of the
        // index to avoid thin pages — matches the sitemap policy below.
        ...(total < 2 ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(loaderData.itemList) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
      ],
    };
  },
  component: IntersectionPage,
  notFoundComponent: () => {
    const destination = platformCategoryNotFoundEgressDestination("platforms");
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="h-display-2 text-ink">Nothing here yet</h1>
        <p className="mt-3 text-sm text-ink-muted">
          No resources match that platform and category combination.
        </p>
        {destination ? (
          <Link
            to={destination.to}
            className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 font-medium text-background hover:opacity-90"
            onClick={() =>
              trackEvent(
                platformCategoryNotFoundEgressAnalyticsEvent(),
                platformCategoryNotFoundEgressAnalyticsData(),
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

function IntersectionPage() {
  const { platform, category } = Route.useParams();
  const {
    platformLabel: pLabel,
    categoryLabel: cLabel,
    total,
    entries,
    attribution,
    posture,
    highlights,
    stats,
    newestTitle,
  }: PlatformCategoryData = Route.useLoaderData();
  const browseDestination = platformCategoryBrowseDestination(platform, category);

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Directory", to: "/browse" },
          { label: "Platforms", to: "/for" },
          { label: pLabel, to: "/for/$platform", params: { platform } },
          { label: cLabel },
        ]}
        home
      />
      <header className="mt-6 max-w-3xl">
        <div className="eyebrow">{total} compatible resources</div>
        <h1 className="mt-2 h-display-1 text-ink text-balance">
          Claude {cLabel} for {pLabel}
        </h1>
        <p className="mt-4 text-pretty text-base text-ink-muted sm:text-lg">
          {total} Claude {cLabel} that work with <span className="text-ink">{pLabel}</span>, curated
          and metadata-reviewed in HeyClaude.
          {posture.trusted > 0 ? <> {posture.pct}% sit in the trusted tier.</> : null}
          {newestTitle ? <> Most recent addition: {newestTitle}.</> : null}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          {(() => {
            const destination = platformCategoryPlatformDestination(platform);
            if (!destination) return null;
            return (
              <Link
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    platformCategoryPlatformAnalyticsEvent(),
                    platformCategoryPlatformAnalyticsData(platform, category, total),
                  )
                }
                className="story-link font-medium text-ink"
              >
                All {pLabel} resources →
              </Link>
            );
          })()}
          <span aria-hidden className="text-ink-subtle">
            ·
          </span>
          {(() => {
            const destination = platformCategoryCategoryDestination(category);
            if (!destination) return null;
            return (
              <Link
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    platformCategoryCategoryAnalyticsEvent(),
                    platformCategoryCategoryAnalyticsData(platform, category, total),
                  )
                }
                className="story-link font-medium text-ink"
              >
                All Claude {cLabel} →
              </Link>
            );
          })()}
        </div>
      </header>

      <HubHighlights
        highlights={highlights}
        caption={`Standout ${cLabel} for ${pLabel}, picked from this slice's own metadata — trust tier, provenance, documentation, and recency.`}
      />

      <h2 className="mt-12 h-display-2 text-ink">
        {total > entries.length ? "Recommended" : "All"} {cLabel} for {pLabel}
      </h2>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => (
          <ResourceCard
            key={`${e.category}/${e.slug}`}
            entry={e}
            attribution={attribution[`${e.category}/${e.slug}`]}
            variant="grid"
            analyticsSurface="platform-category"
            showCategory={false}
          />
        ))}
      </div>
      {browseDestination && total > entries.length ? (
        <Link
          to={browseDestination.to}
          search={browseDestination.search}
          onClick={() =>
            trackEvent(
              platformCategoryBrowseAnalyticsEvent(),
              platformCategoryBrowseAnalyticsData(platform, category, total),
            )
          }
          className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-background hover:opacity-90"
        >
          Browse all {total} <ArrowRight className="h-4 w-4" />
        </Link>
      ) : null}

      <HubSignalStats
        stats={stats}
        total={total}
        surface="platform-category"
        browseBase={{ platform, category }}
      />

      <NewsletterInline
        variant="quiet"
        title={`New ${pLabel} resources, weekly`}
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={`for:${platform}:${category}`}
        className="mt-14"
      />
    </PageContainer>
  );
}
