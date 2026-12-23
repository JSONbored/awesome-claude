import * as React from "react";
import { trendingChipLabel, trendingReasonLabel } from "@/lib/trending-momentum-lib";
import { createFileRoute, Link, stripSearchParams, useHydrated } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ArrowRight, Clock, Flame, Info, Rss, Star, TrendingUp } from "lucide-react";
import type { TrendingData, TrendingRow } from "@/data/trending-page";
import { PageContainer } from "@/components/page-container";
import { ListingSummaryLine } from "@/components/listing-summary-line";
import { TrendingPodium } from "@/components/trending-podium";
import { ActivityBoard } from "@/components/activity-board";
import { ShareMenu } from "@/components/share-menu";
import { FilterChip, FilterChipGroup } from "@/components/filter-chip";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CATEGORIES } from "@/types/registry";
import { formatCompact } from "@/lib/format";
import { breadcrumbScript, itemListScript } from "@/lib/seo-jsonld";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { trackEvent } from "@/lib/analytics";
import {
  trendingCategoryFilterAnalyticsData,
  trendingCategoryFilterAnalyticsEvent,
  trendingChromeAnalyticsData,
  trendingChromeAnalyticsEvent,
  trendingChromeDestination,
  trendingFilterResetAnalyticsData,
  trendingFilterResetAnalyticsEvent,
  trendingListEntryAnalyticsData,
  trendingListEntryAnalyticsEvent,
  trendingRankingReasonOpenAnalyticsData,
  trendingRankingReasonOpenAnalyticsEvent,
  trendingShareAnalyticsData,
  trendingShareAnalyticsEvent,
  type TrendingListWindow,
  type TrendingShareAction,
} from "@/lib/trending-entry-cta-events";
import {
  firstOfEachCategory,
  TRENDING_PER_CATEGORY,
  TRENDING_WINDOW_OPTIONS,
} from "@/lib/trending-window-lib";

const defaultSearch = {
  window: "all" as const,
  category: "",
};

const trendingSchema = z.object({
  window: z.enum(["7d", "30d", "all"]).catch(defaultSearch.window).default(defaultSearch.window),
  category: z.string().catch(defaultSearch.category).default(defaultSearch.category),
});

/** The list without a category filter shows this many. */
const LIST_LENGTH = 50;

const loadTrending = createServerFn({ method: "GET" }).handler(async () => {
  const { trendingPage } = await import("@/data/trending-page");
  return trendingPage();
});

// Same card for og:image and twitter:image; the inputs are static.
const OG_IMAGE = ogImageUrl({ title: "Trending Claude workflows", eyebrow: "Trending" });

export const Route = createFileRoute("/trending")({
  validateSearch: trendingSchema,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadTrending(),
  head: ({ loaderData }) => ({
    meta: [
      { title: "Trending Claude workflows — HeyClaude" },
      {
        name: "description",
        content:
          "Trending Claude Code MCP servers, agents, skills, hooks, and commands rising in the directory: new additions and actively maintained projects.",
      },
      { property: "og:url", content: absoluteUrl("/trending") },
      {
        property: "og:image",
        content: OG_IMAGE,
      },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        name: "twitter:image",
        content: OG_IMAGE,
      },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/trending") }],
    scripts: [
      breadcrumbScript([
        { name: "Directory", path: "/browse" },
        { name: "Trending", path: "/trending" },
      ]),
      itemListScript(
        (loaderData?.rows ?? []).slice(0, LIST_LENGTH).map((row) => ({
          name: row.title,
          path: `/entry/${row.category}/${row.slug}`,
        })),
        { name: "Trending Claude workflows" },
      ),
    ],
  }),
  component: TrendingPage,
});

function MovementCell({
  entry,
  window,
  categoryFilter,
}: {
  entry: TrendingRow;
  window: TrendingListWindow;
  categoryFilter: string;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() =>
              trackEvent(
                trendingRankingReasonOpenAnalyticsEvent(),
                trendingRankingReasonOpenAnalyticsData(
                  entry.category,
                  entry.slug,
                  window,
                  categoryFilter,
                  "live",
                  entry.reasons.length,
                  true,
                ),
              )
            }
            className="inline-flex items-center gap-1 rounded-sm font-mono text-sm tabular-nums text-trust-trusted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            aria-label="Why is this ranked here?"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{trendingChipLabel(entry.reasons)}</span>
            <Info className="h-3 w-3 text-ink-subtle" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" className="max-w-[240px] bg-ink text-background">
          <div className="space-y-1 text-[11px]">
            <div className="font-medium">Why it is rising</div>
            <ul className="space-y-0.5 opacity-80">
              {entry.reasons.map((reason) => (
                <li key={reason}>{trendingReasonLabel(reason)}</li>
              ))}
            </ul>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function TrendingPage() {
  const requested = Route.useSearch();
  // The build wrote the page without filters, so the first render has none either.
  const sp = useHydrated() ? requested : defaultSearch;
  const navigate = Route.useNavigate();
  const { asOf, rows: allRows }: TrendingData = Route.useLoaderData();
  const asOfMs = Date.parse(asOf);

  const { rows, counts, countsByWindow } = React.useMemo(() => {
    const within = (window: TrendingListWindow) => firstOfEachCategory(allRows, window, asOfMs);
    const inCategory = (candidates: TrendingRow[], category: string) =>
      category
        ? candidates.filter((row) => row.category === category)
        : candidates.slice(0, LIST_LENGTH);
    const windowed = within(sp.window);
    return {
      rows: inCategory(windowed, sp.category),
      counts: Object.fromEntries(
        ["", ...CATEGORIES.map(({ id }) => id)].map((id) => [id, inCategory(windowed, id).length]),
      ),
      countsByWindow: Object.fromEntries(
        TRENDING_WINDOW_OPTIONS.map(({ id }) => [id, inCategory(within(id), sp.category).length]),
      ),
    };
  }, [allRows, asOfMs, sp.category, sp.window]);
  const podium = rows.slice(0, 3);
  const list = rows.slice(3);

  const set = (patch: Partial<typeof sp>) =>
    navigate({ search: (prev: typeof sp) => ({ ...prev, ...patch }) });

  const onTrendingListEntryClick = React.useCallback(
    (entry: TrendingRow, rank: number) => {
      trackEvent(
        trendingListEntryAnalyticsEvent(),
        trendingListEntryAnalyticsData(
          entry.category,
          entry.slug,
          rank,
          list.length,
          sp.window,
          sp.category,
          "live",
        ),
      );
    },
    [list.length, sp.category, sp.window],
  );

  const shareParams = new URLSearchParams();
  if (sp.window !== defaultSearch.window) shareParams.set("window", sp.window);
  if (sp.category) shareParams.set("category", sp.category);
  const shareQuery = shareParams.toString();
  const shareUrl = `/trending${shareQuery ? `?${shareQuery}` : ""}`;

  const trackCategoryFilter = (categoryFilter: string, active: boolean, matchCount: number) => {
    trackEvent(
      trendingCategoryFilterAnalyticsEvent(),
      trendingCategoryFilterAnalyticsData(
        categoryFilter,
        active,
        matchCount,
        allRows.length,
        sp.window,
        "live",
      ),
    );
  };

  const trackFilterReset = () => {
    trackEvent(
      trendingFilterResetAnalyticsEvent(),
      trendingFilterResetAnalyticsData(sp.category, sp.window, "live"),
    );
  };

  const trackChrome = (
    destination: "rss" | "brief" | "browse",
    placement: "header" | "footer" | "empty",
  ) => {
    trackEvent(
      trendingChromeAnalyticsEvent(),
      trendingChromeAnalyticsData(destination, placement, sp.window, sp.category, "live"),
    );
  };

  const trackShare = (action: TrendingShareAction) => {
    trackEvent(
      trendingShareAnalyticsEvent(),
      trendingShareAnalyticsData(sp.window, sp.category, "live", action),
    );
  };

  return (
    <PageContainer className="py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-trust-limited" />
            <span className="eyebrow">Trending · rising in the directory</span>
          </div>
          <h1 className="mt-2 h-display-1 text-ink text-balance">
            What is rising in Claude tooling
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-base text-ink-muted sm:text-lg">
            New additions and projects whose maintainers are shipping right now, ordered by how
            recently they landed, how recently their source repository changed and how many
            developers star it, with at most {TRENDING_PER_CATEGORY} of one category. Votes and
            clicks never move the ranking, and HeyClaude&apos;s own packages are left out.
          </p>
          <p className="mt-2 font-mono text-xs text-ink-subtle">
            {rows.length} {rows.length === 1 ? "resource" : "resources"} as of{" "}
            {new Date(asOfMs).toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
              timeZone: "UTC",
            })}{" "}
            (UTC)
          </p>
          {(() => {
            const destination = trendingChromeDestination("brief");
            return destination?.kind === "route" ? (
              <Link
                to={destination.to}
                onClick={() => trackChrome("brief", "header")}
                className="mt-3 inline-flex items-center gap-2 text-sm text-ink-muted hover:text-ink"
              >
                Weekly Brief · this week's issue →
              </Link>
            ) : null;
          })()}
        </div>
        <div className="flex items-center gap-2">
          <ShareMenu
            url={shareUrl}
            title="Trending Claude workflows"
            description="MCP servers, agents, skills and commands rising in the HeyClaude directory."
            onShareAction={(action) => {
              if (
                action === "copy-link" ||
                action === "copy-markdown" ||
                action === "system-share"
              ) {
                trackShare(action);
              }
            }}
          />
          {(() => {
            const destination = trendingChromeDestination("rss");
            return destination?.kind === "href" ? (
              <a
                href={destination.href}
                onClick={() => trackChrome("rss", "header")}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <Rss className="h-3.5 w-3.5" /> RSS
              </a>
            ) : null;
          })()}
        </div>
      </div>

      <div className="sticky top-16 z-20 -mx-4 mt-8 border-y border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
            <Clock className="h-3 w-3" />
            recency · upstream activity · stars
          </div>
        </div>

        <div className="relative mt-3 -mx-1 space-y-2">
          <div className="overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[role=radiogroup]]:w-max [&_[role=radiogroup]]:flex-nowrap [&_[role=radiogroup]]:gap-1.5">
            <FilterChipGroup label="Filter by time window" multi={false}>
              {TRENDING_WINDOW_OPTIONS.map((option) => {
                const active = sp.window === option.id;
                const count = countsByWindow[option.id];
                return (
                  <FilterChip
                    key={option.id}
                    role="radio"
                    active={active}
                    count={count}
                    onClick={() => {
                      if (active) return;
                      set({ window: option.id });
                    }}
                  >
                    {option.label}
                  </FilterChip>
                );
              })}
            </FilterChipGroup>
          </div>
          <div className="overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[role=radiogroup]]:w-max [&_[role=radiogroup]]:flex-nowrap [&_[role=radiogroup]]:gap-1.5">
            <FilterChipGroup label="Filter by category" multi={false}>
              <FilterChip
                role="radio"
                active={!sp.category}
                onClick={() => {
                  trackCategoryFilter("", true, counts[""]);
                  set({ category: "" });
                }}
                count={counts[""]}
              >
                All
              </FilterChip>
              {CATEGORIES.map((category) => {
                const count = counts[category.id];
                const active = sp.category === category.id;
                return (
                  <FilterChip
                    key={category.id}
                    role="radio"
                    active={active}
                    disabled={count === 0 && !active}
                    count={count}
                    onClick={() => {
                      trackCategoryFilter(category.id, !active, count);
                      set({ category: active ? "" : category.id });
                    }}
                  >
                    {category.label}
                  </FilterChip>
                );
              })}
            </FilterChipGroup>
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
        </div>
      </div>

      {podium.length > 0 && <TrendingPodium entries={podium} />}

      {rows.length === 0 ? (
        <div className="mt-12 flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-12 text-center">
          <div className="font-display text-lg font-semibold text-ink">
            No resources in this slice
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            Try another category or a longer time window.
          </p>
          <button
            type="button"
            onClick={() => {
              trackFilterReset();
              set({ window: "all", category: "" });
            }}
            className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-background transition-transform hover:bg-ink/90 active:translate-y-px"
          >
            Reset filters
          </button>
        </div>
      ) : list.length > 0 ? (
        <ol className="mt-6 overflow-hidden rounded-xl border border-border bg-surface">
          {list.map((entry, index) => (
            <li
              key={`${entry.category}/${entry.slug}`}
              className="grid grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-border px-4 py-3.5 last:border-0 hover:bg-surface-2 sm:grid-cols-[56px_1fr_120px_auto] sm:gap-4 sm:px-5 sm:py-4"
            >
              <div className="font-display text-lg font-semibold tabular-nums text-ink-subtle sm:text-3xl">
                {String(index + 4).padStart(2, "0")}
              </div>
              <div className="min-w-0">
                <Link
                  to="/entry/$category/$slug"
                  params={{ category: entry.category, slug: entry.slug }}
                  onClick={() => onTrendingListEntryClick(entry, index + 4)}
                  className="block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <div className="font-display text-base font-semibold text-ink hover:underline">
                    {entry.title}
                  </div>
                  <p className="line-clamp-2 text-sm text-ink-muted sm:line-clamp-1">
                    {entry.description}
                  </p>
                </Link>
                <ListingSummaryLine entry={entry} flag={entry.flag} className="mt-1" />
              </div>
              <div className="hidden flex-col items-end gap-0.5 font-mono text-xs text-ink-muted tabular-nums sm:flex">
                {typeof entry.stars === "number" && (
                  <div className="flex items-center gap-1" title="Source repository stars">
                    <Star className="h-3 w-3" /> {formatCompact(entry.stars)}
                  </div>
                )}
              </div>
              <MovementCell entry={entry} window={sp.window} categoryFilter={sp.category} />
            </li>
          ))}
        </ol>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
        <div className="flex items-center gap-2 text-ink-muted">
          <Rss className="h-4 w-4" /> Subscribe to the trending feed
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { destination: "rss" as const, label: "RSS", icon: true, primary: false },
              {
                destination: "brief" as const,
                label: "Weekly Brief →",
                icon: false,
                primary: false,
              },
              { destination: "browse" as const, label: "Browse all", icon: false, primary: true },
            ] as const
          ).map((item) => {
            const destination = trendingChromeDestination(item.destination);
            if (!destination) return null;
            const className = item.primary
              ? "inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-background transition-transform hover:opacity-90 active:translate-y-px"
              : "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink transition-transform hover:bg-surface-2 active:translate-y-px";
            if (destination.kind === "href") {
              return (
                <a
                  key={item.destination}
                  href={destination.href}
                  onClick={() => trackChrome(item.destination, "footer")}
                  className={className}
                >
                  {item.icon ? <Rss className="h-3.5 w-3.5" /> : null}
                  {item.label}
                </a>
              );
            }
            return (
              <Link
                key={item.destination}
                to={destination.to}
                onClick={() => trackChrome(item.destination, "footer")}
                className={className}
              >
                {item.label}
                {item.destination === "browse" ? <ArrowRight className="h-3.5 w-3.5" /> : null}
              </Link>
            );
          })}
        </div>
      </div>
      {/* It asks its API once it is mounted, so it takes the filter of the address at once. */}
      <ActivityBoard category={requested.category} />
    </PageContainer>
  );
}
