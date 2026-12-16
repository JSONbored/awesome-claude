import { readEntryCards } from "@/lib/directory-navigation";
import { comparisonGuidance } from "@/data/comparison-guidance";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { createServerFn } from "@tanstack/react-start";
import { parseEntryRef } from "@/lib/entry-identity";
import { ComparisonTable } from "@/components/comparison-table";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { comparisonItemListJsonLd } from "@/lib/comparison-itemlist-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";
import { getComparison } from "@/data/comparisons";
import { compareCuratedInteractiveUiState } from "@/lib/compare-curated-interactive-ui-lib";

import { trackEvent } from "@/lib/analytics";
import {
  compareCuratedEgressAnalyticsData,
  compareCuratedEgressAnalyticsEvent,
  compareCuratedEgressDestination,
  compareCuratedNotFoundEgressAnalyticsData,
  compareCuratedNotFoundEgressAnalyticsEvent,
} from "@/lib/compare-curated-egress-cta-events";

const loadComparisonEntries = createServerFn({ method: "GET" })
  .validator((slug: string) => {
    if (typeof slug !== "string") throw notFound();
    return slug;
  })
  .handler(async ({ data: slug }) => {
    const comparison = getComparison(slug);
    if (!comparison) throw notFound();
    const { entryByRef } = await import("@/data/entries");
    return comparison.refs.flatMap((ref) => {
      const id = parseEntryRef(ref);
      const entry = id && entryByRef(id.category, id.slug);
      return entry ? [entry] : [];
    });
  });

export const Route = createFileRoute("/compare/$slug")({
  loader: async ({ params }) => {
    const comparison = getComparison(params.slug);
    if (!comparison) throw notFound();
    const cards = typeof window !== "undefined" ? await readEntryCards(comparison.refs) : null;
    const entries = cards ?? (await loadComparisonEntries({ data: params.slug }));
    if (entries.length < 2) throw notFound();
    return {
      comparison,
      entries,
      itemList: comparisonItemListJsonLd(comparison, entries, absoluteUrl),
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [] };
    const { comparison, itemList } = loaderData;
    const url = absoluteUrl(`/compare/${comparison.slug}`);
    const ogImage = ogImageUrl({
      title: comparison.heading,
      eyebrow: "Compare",
      description: comparison.seoDescription,
    });
    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Directory", item: absoluteUrl("/browse") },
      { name: "Compare", item: absoluteUrl("/compare") },
      { name: comparison.heading, item: url },
    ]);
    return {
      meta: [
        { title: `${comparison.title} — HeyClaude` },
        { name: "description", content: comparison.seoDescription },
        { property: "og:title", content: comparison.title },
        { property: "og:description", content: comparison.seoDescription },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage, "article"),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(itemList) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
      ],
    };
  },
  component: ComparisonPage,
  notFoundComponent: () => {
    const destination = compareCuratedEgressDestination("not-found");
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="h-display-2 text-ink">Comparison not found</h1>
        {destination ? (
          <Link
            to={destination.to}
            className="mt-4 inline-block text-ink-muted hover:text-ink"
            onClick={() =>
              trackEvent(
                compareCuratedNotFoundEgressAnalyticsEvent(),
                compareCuratedNotFoundEgressAnalyticsData(),
              )
            }
          >
            ← Build your own comparison
          </Link>
        ) : null}
      </div>
    );
  },
});

function ComparisonPage() {
  const { comparison, entries: catalog } = Route.useLoaderData();
  const { slug } = comparison;
  const guide = comparisonGuidance[comparison.slug];
  const guideId = slug === "database-mcp-servers" ? "database-access" : "choice-guide";
  const curatedUi = compareCuratedInteractiveUiState(comparison.refs, catalog);
  if (!curatedUi.renderable) return null;
  const { entries, bannerTexts, interactiveSearch, interactiveLinkLabel } = curatedUi;

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6">
      <Breadcrumbs
        items={[
          { label: "Directory", to: "/browse" },
          { label: "Compare", to: "/compare" },
          { label: comparison.heading },
        ]}
        home
      />
      <header className="mt-6 max-w-3xl">
        <div className="eyebrow">{entries.length} compared</div>
        <h1 className="mt-2 h-display-1 text-ink text-balance">{comparison.heading}</h1>
        <p className="mt-4 text-pretty text-base text-ink-muted sm:text-lg">{comparison.intro}</p>
        {bannerTexts.length > 0 ? (
          <div className="mt-4 space-y-1.5">
            {bannerTexts.map((text) => (
              <p key={text} className="text-sm text-ink-muted">
                {text}
              </p>
            ))}
          </div>
        ) : null}
        {interactiveSearch
          ? (() => {
              const destination = compareCuratedEgressDestination(
                "interactive",
                interactiveSearch.ids,
              );
              if (!destination || !("search" in destination)) return null;
              return (
                <Link
                  to={destination.to}
                  search={destination.search}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
                  onClick={() =>
                    trackEvent(
                      compareCuratedEgressAnalyticsEvent(),
                      compareCuratedEgressAnalyticsData("interactive", entries.length, true),
                    )
                  }
                >
                  <ArrowLeft className="h-4 w-4" /> {interactiveLinkLabel}
                </Link>
              );
            })()
          : null}
      </header>

      {guide && (
        <section className="mt-10 border-t border-border pt-8" aria-labelledby={guideId}>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id={guideId} className="font-display text-2xl font-semibold text-ink">
              {guide.question}
            </h2>
            <a href="#comparison-table" className="text-sm text-ink underline underline-offset-4">
              Jump to comparison table ↓
            </a>
          </div>
          <p className="mt-3 text-sm text-ink-muted">{guide.first}</p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {entries
              .filter((entry) => guide.advice[entry.slug])
              .map((entry) => (
                <article
                  key={entry.slug}
                  className="rounded-xl border border-border bg-surface p-5"
                >
                  <h3 className="font-medium text-ink">
                    <Link
                      to="/entry/$category/$slug"
                      params={{ category: entry.category, slug: entry.slug }}
                      className="underline underline-offset-4"
                    >
                      {entry.title}
                    </Link>
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-ink-muted">
                    {guide.advice[entry.slug]}
                  </p>
                  {(entry.docsUrl ?? entry.sourceUrl) && (
                    <a
                      className="mt-3 inline-block text-sm text-ink underline underline-offset-4"
                      href={entry.docsUrl ?? entry.sourceUrl}
                      rel="noreferrer"
                    >
                      View source<span className="sr-only"> for {entry.title}</span>
                    </a>
                  )}
                </article>
              ))}
          </div>
          {entries.every((entry) => entry.category === "mcp") && (
            <p className="mt-4 text-sm leading-6 text-ink-muted">
              Start with the{" "}
              <Link
                className="text-ink underline"
                to="/entry/$category/$slug"
                params={{ category: "guides", slug: "claude-mcp-server-setup-guide" }}
              >
                MCP setup guide
              </Link>{" "}
              and review{" "}
              <Link
                className="text-ink underline"
                to="/entry/$category/$slug"
                params={{ category: "guides", slug: "mcp-server-auth-least-privilege" }}
              >
                how to scope access
              </Link>{" "}
              before connecting a server.
            </p>
          )}
          <p className="mt-5 max-w-3xl text-sm leading-6 text-ink-muted">
            <strong className="font-medium text-ink">Check the result. </strong>
            {guide.check}
          </p>
        </section>
      )}

      <div id="comparison-table" tabIndex={-1} className="mt-8 scroll-mt-24">
        <ComparisonTable entries={entries} showNextActions />
      </div>

      <NewsletterInline
        variant="quiet"
        title="More comparisons, weekly"
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={`compare:${comparison.slug}`}
        className="mt-14"
      />
    </div>
  );
}
