import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PageContainer } from "@/components/page-container";
import { CalendarDays, User, ArrowLeft } from "lucide-react";
import type { BestListData } from "@/data/best-pages";
import type { BestPick } from "@/data/entries";
import type { Entry } from "@/types/registry";
import { ResourceCard } from "@/components/resource-card";
import { ComparisonTable } from "@/components/comparison-table";
import { compareBestInteractiveUiState } from "@/lib/compare-best-interactive-ui-lib";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { getBestListEditorial } from "@/data/best-list-editorial";
import { trackEvent } from "@/lib/analytics";
import {
  bestDetailCompareAnalyticsData,
  bestDetailCompareAnalyticsEvent,
  bestDetailCompareDestination,
  bestDetailIndexAnalyticsData,
  bestDetailIndexAnalyticsEvent,
  bestDetailIndexDestination,
  bestDetailSubmitAnalyticsData,
  bestDetailSubmitAnalyticsEvent,
  bestDetailSubmitDestination,
} from "@/lib/best-detail-cta-events";
import { entryRef } from "@/lib/entry-identity";
import { openAsDocument } from "@/lib/directory-navigation";
import { stringifyJsonLd } from "@/lib/json-ld";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { useMemo } from "react";

export const Route = createFileRoute("/best/$slug")({
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: async ({ params, location }) => {
    openAsDocument(location);
    const { bestListPage } = await import("@/data/best-pages");
    const page = bestListPage(params.slug);
    if (!page) throw notFound();
    return page;
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return { meta: [] };
    const l = loaderData.list;
    const url = absoluteUrl(`/best/${params.slug}`);
    const ogImage = ogImageUrl({ title: l.title, eyebrow: "Best", description: l.seoDescription });
    return {
      meta: [
        { title: `${l.seoTitle} — HeyClaude` },
        { name: "description", content: l.seoDescription },
        { property: "og:title", content: l.title },
        { property: "og:description", content: l.seoDescription },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage, "article"),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(loaderData.itemList) },
        breadcrumbScript([
          { name: "Directory", path: "/browse" },
          { name: "Best", path: "/best" },
          { name: l.title, path: `/best/${params.slug}` },
        ]),
      ],
    };
  },
  notFoundComponent: BestNotFound,
  component: BestDetail,
});

function BestNotFound() {
  const destination = bestDetailIndexDestination("best");
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center">
      <h1 className="font-display text-3xl text-ink">List not found</h1>
      {destination ? (
        <Link
          to={destination.to}
          onClick={() =>
            trackEvent(
              bestDetailIndexAnalyticsEvent(),
              bestDetailIndexAnalyticsData(null, null, "not-found"),
            )
          }
          className="mt-4 inline-block text-ink-muted hover:text-ink"
        >
          ← Back to all lists
        </Link>
      ) : null}
    </div>
  );
}

function BestDetail() {
  const { list, entries, attribution }: BestListData = Route.useLoaderData();
  const editorial = getBestListEditorial(list.slug);

  type Resolved = BestPick & { entry: Entry };
  const resolved = useMemo(() => {
    const byRef = new Map(entries.map((entry) => [entryRef(entry), entry]));
    return list.picks.flatMap((pick): Resolved[] => {
      const entry = byRef.get(pick.ref);
      return entry ? [{ ...pick, entry }] : [];
    });
  }, [list, entries]);

  const compareEntries = useMemo(() => resolved.slice(0, 5).map((p) => p.entry), [resolved]);
  const compareUi = useMemo(() => compareBestInteractiveUiState(compareEntries), [compareEntries]);
  const indexDestination = bestDetailIndexDestination("best");
  const submitDestination = bestDetailSubmitDestination("submit");

  return (
    <PageContainer className="py-12">
      <Breadcrumbs
        home
        items={[
          {
            label: "Best lists",
            to: indexDestination?.to ?? "/best",
            onClick: () =>
              trackEvent(
                bestDetailIndexAnalyticsEvent(),
                bestDetailIndexAnalyticsData(list.slug, resolved.length, "breadcrumb"),
              ),
          },
          { label: list.title },
        ]}
      />

      <div className="mt-6 eyebrow">
        {list.eyebrow} · {list.category} · {resolved.length} picks
      </div>
      <h1 className="mt-2 h-display-1 text-ink text-balance">{list.title}</h1>
      <p className="mt-4 max-w-2xl text-pretty text-lg text-ink-muted">{list.subtitle}</p>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-subtle">
        <span className="inline-flex items-center gap-1.5">
          <User className="h-3.5 w-3.5" /> Curated by {list.curator}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" /> Updated {list.updatedAt}
        </span>
      </div>

      <blockquote className="mt-8 max-w-3xl border-l-2 border-accent pl-5">
        <p className="drop-cap text-pretty text-ink-muted">{list.intro}</p>
      </blockquote>

      {editorial && (
        <>
          <section className="mt-8 max-w-3xl rounded-xl border border-accent/30 bg-accent/5 p-5">
            <div className="eyebrow mb-1 text-accent-ink dark:text-accent">Short answer</div>
            <p className="text-pretty text-ink">{editorial.shortAnswer}</p>
          </section>
          <section className="mt-8">
            <h2 className="h-display-2 text-ink">How to choose</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {editorial.decisionCriteria.map((criterion) => (
                <div
                  key={criterion.label}
                  className="rounded-lg border border-border bg-surface p-4"
                >
                  <dt className="font-display text-sm font-semibold text-ink">{criterion.label}</dt>
                  <dd className="mt-1 text-sm text-ink-muted">{criterion.detail}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}

      {compareUi?.showCompareSection ? (
        <section className="mt-10">
          <h2 className="h-display-2 text-ink">Compared at a glance</h2>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted">
            The top {Math.min(resolved.length, 5)} picks side by side on trust, install, platform
            support, and disclosed notes — full rationale for each below.
          </p>
          {compareUi.bannerTexts.length > 0 ? (
            <div className="mt-4 space-y-1.5">
              {compareUi.bannerTexts.map((text) => (
                <p key={text} className="text-sm text-ink-muted">
                  {text}
                </p>
              ))}
            </div>
          ) : null}
          <div className="mt-5">
            <ComparisonTable entries={compareEntries} showNextActions />
          </div>
          {compareUi.interactiveSearch
            ? (() => {
                const destination = bestDetailCompareDestination(compareUi.interactiveSearch.ids);
                if (!destination) return null;
                return (
                  <Link
                    to={destination.to}
                    search={destination.search}
                    onClick={() =>
                      trackEvent(
                        bestDetailCompareAnalyticsEvent(),
                        bestDetailCompareAnalyticsData(
                          list.slug,
                          resolved.length,
                          compareEntries.length,
                          true,
                        ),
                      )
                    }
                    className="mt-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {compareUi.interactiveLinkLabel}
                  </Link>
                );
              })()
            : null}
        </section>
      ) : null}

      <ol className="mt-10 flex flex-col gap-6 stagger-children">
        {resolved.map((p: Resolved, i: number) => (
          <li
            key={p.ref}
            className="surface-raised grid gap-4 rounded-xl border border-border bg-surface p-5 sm:grid-cols-[3rem_1fr]"
          >
            <div className="font-display text-4xl font-semibold leading-none tabular-nums text-ink-subtle">
              {String(i + 1).padStart(2, "0")}
            </div>
            <div className="flex flex-col gap-3">
              <ResourceCard
                entry={p.entry}
                attribution={attribution[p.ref]}
                variant="grid"
                analyticsSurface="best-collection"
              />
              <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
                <div className="eyebrow mb-1 text-accent-ink dark:text-accent">
                  Why it made the cut
                </div>
                <p className="text-pretty text-ink">{p.why}</p>
                {p.reachForInstead && (
                  <>
                    <div className="eyebrow mb-1 mt-3">Reach for instead</div>
                    <p className="text-pretty text-ink-muted">{p.reachForInstead}</p>
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-12 flex items-center justify-between rounded-xl border border-dashed border-border p-5 text-sm">
        <p className="text-ink-muted">
          Missing a pick? Propose an edit to this list — every change goes through the same review
          queue as new entries.
        </p>
        {submitDestination ? (
          <Link
            to={submitDestination.to}
            onClick={() =>
              trackEvent(
                bestDetailSubmitAnalyticsEvent(),
                bestDetailSubmitAnalyticsData(list.slug, resolved.length, list.category),
              )
            }
            className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-sm font-medium text-background hover:bg-ink/90"
          >
            Suggest a pick
          </Link>
        ) : null}
      </div>

      <div className="mt-12">
        <NewsletterInline variant="card" source={`best:${list.slug}`} />
      </div>
    </PageContainer>
  );
}
