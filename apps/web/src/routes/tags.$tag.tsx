import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { ListingFlag } from "@/components/listing-flag";
import { ResourceCard } from "@/components/resource-card";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { NewsletterInline } from "@/components/newsletter-inline";
import { HubHighlights, HubSignalStats } from "@/components/hub-highlights";
import { joinList } from "@/lib/join-list-lib";
import { openAsDocument } from "@/lib/directory-navigation";
import type { TagPageData } from "@/lib/tags";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { tagItemListJsonLd } from "@/lib/tag-itemlist-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";
import { trackEvent } from "@/lib/analytics";
import { useCompare } from "@/lib/compare";
import {
  resourceCardEntryAnalyticsData,
  resourceCardEntryAnalyticsEvent,
} from "@/lib/resource-card-cta-events";
import {
  tagsDetailBrowseEgressAnalyticsData,
  tagsDetailBrowseEgressAnalyticsEvent,
  tagsDetailBrowseEgressDestination,
  tagsDetailNotFoundEgressAnalyticsData,
  tagsDetailNotFoundEgressAnalyticsEvent,
  tagsDetailNotFoundEgressDestination,
  tagsDetailRelatedSelectAnalyticsData,
  tagsDetailRelatedSelectAnalyticsEvent,
  tagsDetailRelatedSelectDestination,
} from "@/lib/tags-detail-cta-events";

// One card for all of them. Each card is a file, and Workers Free takes 20,000 files.
const OG_IMAGE = ogImageUrl({ title: "Claude resources by tag", eyebrow: "Tags" });

export const Route = createFileRoute("/tags/$tag")({
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: async ({ params, location }) => {
    openAsDocument(location);
    const { tagPage } = await import("@/lib/tags");
    const page = tagPage(params.tag);
    if (!page) throw notFound();
    return page;
  },
  head: ({ params, loaderData: group }) => {
    if (!group) return { meta: [] };
    const url = absoluteUrl(`/tags/${params.tag}`);
    const title = `Claude ${group.name} resources — HeyClaude`;
    const description = `${group.total} Claude Code ${group.total === 1 ? "resource" : "resources"} tagged "${group.name}" — MCP servers, agents, skills, hooks, commands, rules, and more, curated in HeyClaude.`;
    const itemList = tagItemListJsonLd(
      group.name,
      description,
      [...group.entries, ...group.others],
      absoluteUrl,
    );
    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Directory", item: absoluteUrl("/browse") },
      { name: "Tags", item: absoluteUrl("/tags") },
      { name: group.name, item: url },
    ]);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...ogImageMetaTags(OG_IMAGE),
        // Single-entry tag pages are thin and excluded from the sitemap; keep them usable for
        // in-page tag links but out of the index to match the sitemap policy.
        ...(group.total < 2 ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(itemList) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
      ],
    };
  },
  component: TagHub,
  notFoundComponent: () => {
    const destination = tagsDetailNotFoundEgressDestination("tags");
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="h-display-2 text-ink">Tag not found</h1>
        <p className="mt-3 text-sm text-ink-muted">No resources use that tag yet.</p>
        {destination ? (
          <Link
            to={destination.to}
            className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 font-medium text-background hover:opacity-90"
            onClick={() =>
              trackEvent(
                tagsDetailNotFoundEgressAnalyticsEvent(),
                tagsDetailNotFoundEgressAnalyticsData(),
              )
            }
          >
            Browse all tags <ArrowRight className="h-4 w-4" />
          </Link>
        ) : null}
      </div>
    );
  },
});

function TagHub() {
  const { tag } = Route.useParams();
  const compareCount = useCompare().items.length;
  // The intro names the categories that this tag spans and its trusted-tier share, so each
  // indexable tag page reads differently from the next.
  const {
    slug,
    name,
    total,
    entries,
    others,
    attribution,
    related,
    spread,
    posture,
    highlights,
    stats,
  }: TagPageData = Route.useLoaderData();

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[
          { label: "Directory", to: "/browse" },
          { label: "Tags", to: "/tags" },
        ]}
        eyebrow={`${total} entries`}
        title={<>Claude resources tagged “{name}”</>}
        description={
          <>
            {total} curated Claude Code {total === 1 ? "resource" : "resources"} tagged{" "}
            <span className="text-ink">{name}</span> in the HeyClaude directory
            {spread.length > 0 ? (
              <> — mostly {joinList(spread.map((s) => s.toLowerCase()))}</>
            ) : null}
            .
            {posture.trusted > 0 ? (
              <>
                {" "}
                {posture.trusted} of them {posture.trusted === 1 ? "sits" : "sit"} in the trusted
                tier.
              </>
            ) : null}
          </>
        }
      />

      <div className="mt-6 max-w-3xl">
        {(() => {
          const destination = tagsDetailBrowseEgressDestination(name);
          if (!destination) return null;
          return (
            <Link
              to={destination.to}
              search={destination.search}
              onClick={() =>
                trackEvent(
                  tagsDetailBrowseEgressAnalyticsEvent(),
                  tagsDetailBrowseEgressAnalyticsData(tag, total),
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-background hover:opacity-90"
            >
              Browse &amp; filter tagged resources <ArrowRight className="h-4 w-4" />
            </Link>
          );
        })()}
      </div>

      {related.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="eyebrow mr-1">Related topics</span>
          {related.map((g) => {
            const destination = tagsDetailRelatedSelectDestination(g.slug);
            if (!destination) return null;
            return (
              <Link
                key={g.slug}
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    tagsDetailRelatedSelectAnalyticsEvent(),
                    tagsDetailRelatedSelectAnalyticsData(tag, g.slug, g.count),
                  )
                }
                className="rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-ink-muted transition-colors hover:border-ink/20 hover:text-ink"
              >
                {g.name}
              </Link>
            );
          })}
        </div>
      )}

      <HubHighlights
        highlights={highlights}
        caption={`Standout entries tagged ${name}, picked by their own metadata — trust tier, provenance, documentation, and recency.`}
      />

      <h2 className="mt-12 h-display-2 text-ink">All {name} resources</h2>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => (
          <ResourceCard
            key={`${e.category}/${e.slug}`}
            entry={e}
            attribution={attribution[`${e.category}/${e.slug}`]}
            variant="grid"
            analyticsSurface="tag-hub"
          />
        ))}
      </div>
      {others.length > 0 ? (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-ink underline underline-offset-4">
            {others.length} more
          </summary>
          <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {others.map((e) => (
              <li key={`${e.category}/${e.slug}`}>
                <Link
                  to="/entry/$category/$slug"
                  params={{ category: e.category, slug: e.slug }}
                  onClick={() =>
                    trackEvent(
                      resourceCardEntryAnalyticsEvent(),
                      resourceCardEntryAnalyticsData(
                        e.category,
                        e.slug,
                        "compact",
                        null,
                        compareCount,
                        "tag-hub",
                      ),
                    )
                  }
                  className="text-ink-muted hover:text-ink hover:underline"
                >
                  {e.title}
                </Link>
                {e.flag ? <ListingFlag flag={e.flag} className="ml-2" /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <HubSignalStats stats={stats} total={total} surface="tag-hub" browseBase={{ q: slug }} />

      <NewsletterInline
        variant="quiet"
        title="More resources, weekly"
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={`tag:${slug}`}
        className="mt-14"
      />
    </PageContainer>
  );
}
