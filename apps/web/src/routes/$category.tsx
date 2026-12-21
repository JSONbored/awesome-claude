import { ComparisonLinks } from "@/components/comparison-links";
import { McpConnectLink } from "@/components/mcp-connect-link";
import { createServerFn } from "@tanstack/react-start";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { MAX_QUERY_LENGTH, normalizeSearchQuery } from "@/lib/search-query-tokenization";
import { ArrowRight, Search } from "lucide-react";
import { readCategoryPage } from "@/lib/directory-navigation";
import { isCategoryHub } from "@/lib/category-hub-paths";
import {
  categoryLabels,
  categoryDescriptions,
  categorySeoDescriptions,
  categoryQuickstarts,
} from "@/lib/site";
import { faqFor } from "@/lib/category-faq-lib";
import { ResourceCard } from "@/components/resource-card";
import { SponsoredListing, SponsorLine, SponsorRail } from "@/components/sponsor-strip";
import { useSponsoredEntries } from "@/lib/sponsor-placement";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { NewsletterInline } from "@/components/newsletter-inline";
import { HubHighlights, HubSignalStats } from "@/components/hub-highlights";
import { CategoryRankingTable } from "@/components/category-ranking-table";
import { trackEvent } from "@/lib/analytics";
import {
  categoryHubBrowseAnalyticsData,
  categoryHubBrowseAnalyticsEvent,
  categoryHubBrowseDestination,
  categoryHubNotFoundEgressAnalyticsData,
  categoryHubNotFoundEgressAnalyticsEvent,
  categoryHubNotFoundEgressDestination,
  categoryHubSeeAllAnalyticsData,
  categoryHubSeeAllAnalyticsEvent,
  categoryHubSeeAllDestination,
} from "@/lib/directory-hub-cta-events";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { faqPageJsonLd } from "@/lib/faq-page-jsonld-lib";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl, categoryAccent } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";

// Use the same ranking as Browse. Send only the cards, aggregates, and structured
// data required by this hub rather than loading the full registry in the browser.
const loadCategoryHub = createServerFn({ method: "GET" })
  .validator((category: string) => {
    if (!isCategoryHub(category)) throw notFound();
    return category;
  })
  .handler(async ({ data: category }) => {
    const { getCategoryHubData } = await import("@/lib/category-hub-data.server");
    return getCategoryHubData(category);
  });

export const Route = createFileRoute("/$category")({
  loader: async ({ params }) => {
    if (typeof window !== "undefined") {
      const page = await readCategoryPage(params.category);
      if (page) return page;
    }
    return loadCategoryHub({ data: params.category });
  },
  head: ({ params, loaderData }) => {
    const id = params.category;
    if (!loaderData) return { meta: [] };
    const label = categoryLabels[id] ?? id;
    const path = `/${id}`;
    const url = absoluteUrl(path);
    const title = `Claude ${label} — HeyClaude directory`;
    const { description, itemList } = loaderData;
    const ogImage = ogImageUrl({
      title: `Claude ${label}`,
      eyebrow: label,
      description,
      accent: categoryAccent(id),
    });

    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Directory", item: absoluteUrl("/browse") },
      { name: label, item: url },
    ]);
    // Same faqFor(id, label) data the component renders below, so the schema
    // and the visible <dl> can never disagree.
    const faqPage = faqPageJsonLd(faqFor(id, label));

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage, "website"),
      ],
      links: [
        { rel: "canonical", href: url },
        {
          rel: "alternate",
          type: "application/rss+xml",
          href: absoluteUrl(`/feeds/${id}.xml`),
          title: `Claude ${label} — HeyClaude`,
        },
      ],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(itemList) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
        { type: "application/ld+json", children: stringifyJsonLd(faqPage) },
      ],
    };
  },
  component: CategoryHub,
  notFoundComponent: () => {
    const destination = categoryHubNotFoundEgressDestination("browse");
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="h-display-2 text-ink">Category not found</h1>
        <p className="mt-3 text-sm text-ink-muted">
          That category doesn't exist. Browse the full HeyClaude directory instead.
        </p>
        {destination ? (
          <Link
            to={destination.to}
            className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 font-medium text-background hover:opacity-90"
            onClick={() =>
              trackEvent(
                categoryHubNotFoundEgressAnalyticsEvent(),
                categoryHubNotFoundEgressAnalyticsData(),
              )
            }
          >
            Browse all <ArrowRight className="h-4 w-4" />
          </Link>
        ) : null}
      </div>
    );
  },
});

function CategoryHub() {
  const navigate = useNavigate();
  const { category: id } = Route.useParams();
  const label = categoryLabels[id] ?? id;
  const { total, top, highlights, stats, installableCount, attribution } =
    Route.useLoaderData() as Awaited<ReturnType<typeof loadCategoryHub>>;
  const quickstart = categoryQuickstarts[id] ?? [];
  const faqs = faqFor(id, label);

  // Extractable, citeable lead facts computed from the reviewed metadata.
  const sourcedPct = stats.find((s) => s.key === "sourced")?.pct;
  const safetyPct = stats.find((s) => s.key === "safety")?.pct;

  // A current sponsor's own listings in this category sit first in the grid,
  // labeled. The ranked cards after them keep their order.
  const pinned = useSponsoredEntries(id, top);
  const pinnedKeys = new Set(pinned.map(({ entry }) => `${entry.category}/${entry.slug}`));
  const rankedCards = top.filter((e) => !pinnedKeys.has(`${e.category}/${e.slug}`));

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[{ label: "Directory", to: "/browse" }]}
        eyebrow={`${total} entries`}
        title={`Claude ${label}`}
        description={categorySeoDescriptions[id] ?? categoryDescriptions[id]}
      />

      <div className="mt-6 xl:grid xl:grid-cols-[minmax(0,48rem)_minmax(0,1fr)] xl:items-start xl:gap-10">
        <div className="max-w-3xl">
          <form
            key={id}
            action="/browse"
            method="get"
            role="search"
            aria-label={`Search ${label}`}
            className="flex min-w-0 items-center gap-2 rounded-xl border border-border-strong bg-surface p-1.5 pl-3 focus-within:ring-2 focus-within:ring-accent/40"
            onSubmit={(event) => {
              event.preventDefault();
              const q = normalizeSearchQuery(
                String(new FormData(event.currentTarget).get("q") ?? ""),
              );
              trackEvent(
                categoryHubBrowseAnalyticsEvent(),
                categoryHubBrowseAnalyticsData(id, total),
              );
              navigate({ to: "/browse", search: { category: id, q } });
            }}
          >
            <input type="hidden" name="category" value={id} />
            <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
            <input
              type="search"
              name="q"
              aria-label={`Search ${label}`}
              maxLength={MAX_QUERY_LENGTH}
              placeholder={`Search ${label}`}
              className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted"
            />
            <button
              type="submit"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-ink px-3 text-sm font-medium text-background hover:opacity-90"
            >
              Search
            </button>
          </form>
          {(() => {
            const destination = categoryHubBrowseDestination(id);
            if (!destination) return null;
            return (
              <Link
                to={destination.to}
                search={destination.search}
                onClick={() =>
                  trackEvent(
                    categoryHubBrowseAnalyticsEvent(),
                    categoryHubBrowseAnalyticsData(id, total),
                  )
                }
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink hover:underline"
              >
                Browse &amp; filter all {label} <ArrowRight className="h-4 w-4" />
              </Link>
            );
          })()}
          {quickstart.length > 0 && (
            <div className="mt-6 hidden rounded-xl border border-border bg-surface p-4 sm:block">
              <div className="eyebrow mb-2">Quick start</div>
              <ul className="space-y-1.5 text-sm text-ink-muted">
                {quickstart.map((step) => (
                  <li key={step} className="flex items-start gap-2">
                    <span
                      className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                      aria-hidden
                    />
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <SponsorRail className="hidden xl:block" />
      </div>

      {/*
        On a phone the ranked list comes first: the compare links, then the listings, then the
        highlights and the summary sentence. From sm up this wrapper is a plain block and the
        parts keep their source order.
      */}
      <div className="max-sm:flex max-sm:flex-col">
        {sourcedPct !== undefined && (
          <p className="mt-6 max-w-3xl text-pretty text-sm text-ink-muted max-sm:order-5 max-sm:mt-8">
            Of {total} Claude{" "}
            {label
              .split(" ")
              .map((word) => (word === word.toUpperCase() ? word : word.toLowerCase()))
              .join(" ")}{" "}
            in the directory,{" "}
            <strong className="font-medium text-ink">{sourcedPct}% are source-backed</strong>
            {safetyPct !== undefined ? <>, {safetyPct}% disclose safety notes</> : null}, and{" "}
            <strong className="font-medium text-ink">{installableCount}</strong> ship a one-line
            install command.
          </p>
        )}

        {id === "guides" && (
          <nav aria-label="Start with a task" className="mt-6 max-sm:order-1">
            <h2 className="eyebrow mb-3">Start with a task</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["choose-claude-extension-surface", "Choose a Claude extension type"],
                ["claude-mcp-server-setup-guide", "Connect an MCP server"],
                ["mcp-server-auth-least-privilege", "Limit a server’s permissions"],
              ].map(([slug, title]) => (
                <Link
                  key={slug}
                  to="/entry/$category/$slug"
                  params={{ category: "guides", slug }}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 text-sm font-medium hover:border-border-strong"
                >
                  {title}
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </Link>
              ))}
              <Link
                to="/compare"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 text-sm font-medium hover:border-border-strong"
              >
                Compare tools by task
                <ArrowRight className="size-4 shrink-0" aria-hidden />
              </Link>
            </div>
          </nav>
        )}

        {id === "mcp" && <ComparisonLinks category="mcp" className="max-sm:order-1" />}
        {id === "mcp" && (
          <McpConnectLink
            className="mt-6 max-sm:order-6"
            lead="Search and compare these servers from inside Claude, Cursor or VS Code."
          />
        )}

        <SponsorLine className="mt-8 border-y border-border py-4 max-sm:order-2 max-sm:mt-5 xl:hidden" />

        <HubHighlights
          className="max-sm:order-4"
          highlights={highlights}
          caption={`Standout Claude ${label}, picked from their own metadata — trust tier, provenance, documentation, and recency.`}
        />

        <section className="mt-12 max-sm:order-3 max-sm:mt-8">
          <h2 className="h-display-2 text-ink">Top {label}</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pinned.map(({ entry: e, campaign }) => (
              <SponsoredListing key={`${e.category}/${e.slug}`} campaign={campaign}>
                <ResourceCard
                  entry={e}
                  variant="grid"
                  sponsored
                  attribution={attribution?.[`${e.category}/${e.slug}`]}
                  analyticsSurface="category-hub"
                  showCategory={false}
                />
              </SponsoredListing>
            ))}
            {rankedCards.map((e) => (
              <ResourceCard
                key={`${e.category}/${e.slug}`}
                entry={e}
                variant="grid"
                attribution={attribution?.[`${e.category}/${e.slug}`]}
                analyticsSurface="category-hub"
                showCategory={false}
              />
            ))}
          </div>
          {total > top.length && (
            <div className="mt-5 text-right">
              {(() => {
                const destination = categoryHubSeeAllDestination(id);
                if (!destination) return null;
                return (
                  <Link
                    to={destination.to}
                    search={destination.search}
                    onClick={() =>
                      trackEvent(
                        categoryHubSeeAllAnalyticsEvent(),
                        categoryHubSeeAllAnalyticsData(id, total),
                      )
                    }
                    className="story-link text-sm font-medium text-ink"
                  >
                    See all {total} {label} →
                  </Link>
                );
              })()}
            </div>
          )}
        </section>
      </div>

      {(id === "mcp" || id === "agents" || id === "skills") && (
        <aside
          aria-label="Sponsorship"
          className="mt-8 flex flex-wrap items-center justify-between gap-3 border-y border-border py-5"
        >
          <div className="text-sm">
            <h2 className="font-medium text-ink">
              Reach developers choosing{" "}
              {id === "mcp" ? "an MCP server" : id === "agents" ? "an agent" : "a skill"}
            </h2>
            <p className="mt-1 text-ink-muted">
              Sponsored placements are labeled. Payment never affects editorial review or rankings.
            </p>
          </div>
          <Link
            to="/advertise"
            data-sponsor-surface="category"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-ink underline underline-offset-4"
          >
            Explore sponsorship <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </aside>
      )}

      {/* On a phone the quick start follows the listings it explains. */}
      {quickstart.length > 0 && (
        <div className="mt-8 rounded-xl border border-border bg-surface p-4 sm:hidden">
          <div className="eyebrow mb-2">Quick start</div>
          <ul className="space-y-1.5 text-sm text-ink-muted">
            {quickstart.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <CategoryRankingTable entries={top.slice(0, 12)} label={label} />

      <HubSignalStats
        stats={stats}
        total={total}
        surface="category-hub"
        browseBase={{ category: id }}
      />

      <section className="mt-14">
        <h2 className="h-display-2 text-ink">Frequently asked</h2>
        <dl className="mt-5 space-y-4">
          {faqs.map((item) => (
            <div key={item.q} className="rounded-xl border border-border bg-surface p-5">
              <dt className="font-display text-base font-semibold text-ink">{item.q}</dt>
              <dd className="mt-2 text-sm text-ink-muted">{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <NewsletterInline
        variant="quiet"
        title={`New ${label}, weekly`}
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={`category:${id}`}
        className="mt-14"
      />
    </PageContainer>
  );
}
