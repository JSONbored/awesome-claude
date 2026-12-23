import { ComparisonLinks } from "@/components/comparison-links";
import * as React from "react";
import { createFileRoute, Link, stripSearchParams, useHydrated } from "@tanstack/react-router";
import { ArrowUpRight, BadgeCheck, Search } from "lucide-react";
import { createServerFn } from "@tanstack/react-start";
import { PageContainer } from "@/components/page-container";
import { EntryBrandMark } from "@/components/entry-brand-mark";
import { breadcrumbScript, itemListScript } from "@/lib/seo-jsonld";
import { absoluteUrl } from "@/lib/seo";
import { ogImageUrl } from "@/lib/og-image";
import { trackEvent } from "@/lib/analytics";
import {
  filterTools,
  needsDisclosureBadge,
  PRICING_LABELS,
  toolFamilyCounts,
  toolPricingCounts,
} from "@/lib/tools-directory-lib";
import { ListingFlag } from "@/components/listing-flag";
import { ARCHIVED_FLAG } from "@/lib/resource-card-summary-lib";
import type { CommercialTool } from "@/types/registry";
import { searchParams, text } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import {
  directoryPageEntryDestination,
  toolsDirectoryEntryAnalyticsData,
  toolsDirectoryEntryAnalyticsEvent,
} from "@/lib/directory-page-entry-cta-events";
import {
  toolsPageBrowseAnalyticsData,
  toolsPageBrowseAnalyticsEvent,
  toolsPageChromeDestination,
  toolsPageSubmitAnalyticsData,
  toolsPageSubmitAnalyticsEvent,
  toolsPageTagAnalyticsData,
  toolsPageTagAnalyticsEvent,
  toolsPageTagDestination,
} from "@/lib/tools-page-cta-events";

const defaultSearch = { q: "", family: "", pricing: "" };
const toolsSearch = searchParams(defaultSearch, {
  q: text(),
  family: text(),
  pricing: text(),
});
/** Cards rendered before "Show more"; the full list stays in the ItemList for crawlers. */
const PAGE_SIZE = 48;

// Same card for og:image and twitter:image; the inputs are static.
const OG_IMAGE = ogImageUrl({ title: "Tools that pair well with Claude", eyebrow: "Tools" });

const loadToolsData = createServerFn({ method: "GET" }).handler(async () => {
  const { COMMERCIAL_TOOLS } = await import("@/data/tools");
  return [...COMMERCIAL_TOOLS];
});

export const Route = createFileRoute("/tools/")({
  validateSearch: toolsSearch,
  search: { middlewares: [stripSearchParams(defaultSearch)] },
  staleTime: 5 * 60 * 1000,
  loader: () => loadToolsData(),
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [] };
    return {
      meta: [
        { title: "Tools — HeyClaude" },
        {
          name: "description",
          content:
            "Open-source and commercial tools that pair well with Claude: agent frameworks, coding agents, evals, browser automation, RAG and more.",
        },
        { property: "og:title", content: "Tools that pair well with Claude" },
        {
          property: "og:description",
          content:
            "Explore open-source and commercial tools for Claude. Sponsored placements are labeled.",
        },
        { property: "og:url", content: absoluteUrl("/tools") },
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
      links: [{ rel: "canonical", href: absoluteUrl("/tools") }],
      scripts: [
        breadcrumbScript([
          { name: "Directory", path: "/browse" },
          { name: "Tools", path: "/tools" },
        ]),
        itemListScript(
          // Every tool the grid below renders, matching the other index routes
          // that pass their full array. A truncated ItemList advertised fewer
          // items to crawlers than the page actually shows (#5593).
          loaderData.map((t) => ({
            name: t.name,
            path: `/entry/tools/${t.slug}`,
          })),
          { name: "Claude tools" },
        ),
      ],
    };
  },
  component: ToolsPage,
});

function ToolsPage() {
  const tools = Route.useLoaderData();
  // The page's file is the same for every address, so the first render takes the defaults.
  const requested = Route.useSearch();
  const sp = useHydrated() ? requested : defaultSearch;
  const navigate = Route.useNavigate();
  const browseDestination = toolsPageChromeDestination("browse");
  const submitDestination = toolsPageChromeDestination("submit");
  const [limit, setLimit] = React.useState(PAGE_SIZE);
  // Typing filters locally; the URL follows so a filtered view can be shared.
  const [query, setQuery] = React.useState(sp.q);
  const [syncedQ, setSyncedQ] = React.useState(sp.q);
  if (sp.q !== syncedQ) {
    setSyncedQ(sp.q);
    setQuery(sp.q);
  }

  const families = React.useMemo(() => toolFamilyCounts(tools), [tools]);
  const pricing = React.useMemo(() => toolPricingCounts(tools), [tools]);
  const results = React.useMemo(
    () => filterTools(tools, { q: query, family: sp.family, pricing: sp.pricing }),
    [tools, query, sp.family, sp.pricing],
  );
  const shown = results.slice(0, limit);
  const filtered = Boolean(query.trim() || sp.family || sp.pricing);
  const set = (patch: Partial<typeof sp>) => {
    setLimit(PAGE_SIZE);
    void navigate({ search: (prev: typeof sp) => ({ ...prev, ...patch }), replace: true });
  };

  return (
    <PageContainer>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Tools · {tools.length} picks</div>
          <h1 className="mt-2 h-display-1 text-ink text-balance">
            Tools that pair well with Claude
          </h1>
          <p className="mt-2 max-w-2xl text-ink-muted">
            Find coding agents, evaluation tools and frameworks that work with Claude. For MCP
            servers, skills and hooks, browse{" "}
            {browseDestination ? (
              <Link
                to={browseDestination.to}
                onClick={() =>
                  trackEvent(
                    toolsPageBrowseAnalyticsEvent(),
                    toolsPageBrowseAnalyticsData(tools.length),
                  )
                }
                className="text-ink underline"
              >
                the directory
              </Link>
            ) : (
              "the directory"
            )}
            .
          </p>
        </div>
        {submitDestination ? (
          <Link
            to={submitDestination.to}
            onClick={() =>
              trackEvent(
                toolsPageSubmitAnalyticsEvent(),
                toolsPageSubmitAnalyticsData(tools.length),
              )
            }
            className="inline-flex h-10 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            Submit a tool
          </Link>
        ) : null}
      </div>

      <ComparisonLinks category="tools" />

      <div className="sticky top-14 z-20 -mx-4 mt-8 space-y-3 border-y border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search tools</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(PAGE_SIZE);
              }}
              onBlur={() => {
                if (query !== sp.q) set({ q: query.trim() });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") set({ q: query.trim() });
              }}
              placeholder="Search by name, use or tag"
              className="h-10 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            />
          </label>
          <div role="radiogroup" aria-label="Pricing" className="flex flex-wrap gap-1.5">
            {[{ id: "", label: "Any pricing", count: tools.length }, ...pricing].map((option) => (
              <button
                key={option.id || "any"}
                type="button"
                role="radio"
                aria-checked={sp.pricing === option.id}
                onClick={() => set({ pricing: option.id })}
                className={chipClass(sp.pricing === option.id)}
              >
                {option.label}
                <span className="ml-1 font-mono text-[10px] opacity-70">{option.count}</span>
              </button>
            ))}
          </div>
        </div>
        <div
          role="radiogroup"
          aria-label="What the tool does"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {[{ id: "", label: "Everything", count: tools.length }, ...families].map((option) => (
            <button
              key={option.id || "all"}
              type="button"
              role="radio"
              aria-checked={sp.family === option.id}
              onClick={() => set({ family: sp.family === option.id ? "" : option.id })}
              className={cn(chipClass(sp.family === option.id), "shrink-0")}
            >
              {option.label}
              <span className="ml-1 font-mono text-[10px] opacity-70">{option.count}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="mt-5 text-sm text-ink-muted" aria-live="polite">
        {filtered
          ? `${results.length} of ${tools.length} tools match`
          : `${tools.length} tools, featured first then A–Z`}
        {sp.pricing ? ` · ${PRICING_LABELS[sp.pricing] ?? sp.pricing}` : ""}
      </p>

      {results.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-12 text-center">
          <div className="font-display text-lg font-semibold text-ink">No tools match</div>
          <p className="max-w-sm text-sm text-ink-muted">
            Try a broader word, or clear the filters to see all {tools.length}.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              set({ q: "", family: "", pricing: "" });
            }}
            className="mt-1 inline-flex h-8 items-center rounded-md bg-ink px-3 text-xs font-medium text-background hover:bg-ink/90"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((tool, cardIndex) => (
            <ToolCard key={tool.slug} tool={tool} cardIndex={cardIndex} total={results.length} />
          ))}
        </div>
      )}

      {results.length > shown.length ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
            className="inline-flex h-10 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"
          >
            Show {Math.min(PAGE_SIZE, results.length - shown.length)} more
            <span className="ml-1.5 font-mono text-xs text-ink-subtle">
              {shown.length}/{results.length}
            </span>
          </button>
        </div>
      ) : null}
    </PageContainer>
  );
}

function chipClass(active: boolean) {
  return cn(
    "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors",
    active
      ? "border-ink bg-ink text-background"
      : "border-border bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink",
  );
}

function ToolCard({
  tool: t,
  cardIndex,
  total,
}: {
  tool: CommercialTool;
  cardIndex: number;
  total: number;
}) {
  const entryDestination = directoryPageEntryDestination("tools", t.slug);
  const trackOpen = () =>
    trackEvent(
      toolsDirectoryEntryAnalyticsEvent(),
      toolsDirectoryEntryAnalyticsData(t.slug, cardIndex, total),
    );
  const header = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <EntryBrandMark entry={t} size="md" className="mt-0.5" />
          <div className="min-w-0">
            <div className="font-display text-lg font-semibold text-ink">{t.name}</div>
            <div className="mt-0.5 text-xs text-ink-muted">
              {t.category.replace(/-/g, " ")} · {PRICING_LABELS[t.pricingModel] ?? t.pricingModel}
            </div>
          </div>
        </div>
        {t.archived ? <ListingFlag flag={ARCHIVED_FLAG} /> : null}
        {needsDisclosureBadge(t.disclosure) ? <DisclosureBadge value={t.disclosure} /> : null}
      </div>
      <p className="line-clamp-3 text-sm text-ink-muted">{t.tagline}</p>
    </>
  );
  return (
    <article className="group flex flex-col gap-3 rounded-xl border border-border bg-surface p-5 transition-colors duration-200 ease-out hover:bg-surface-2">
      {entryDestination ? (
        <Link
          to={entryDestination.to}
          params={entryDestination.params}
          onClick={trackOpen}
          className="flex flex-col gap-3"
        >
          {header}
        </Link>
      ) : (
        <div className="flex flex-col gap-3">{header}</div>
      )}
      <div className="mt-auto flex items-center justify-between text-xs text-ink-muted">
        <div className="flex flex-wrap gap-1">
          {t.tags.slice(0, 3).map((tag) => {
            const destination = toolsPageTagDestination(tag);
            if (!destination) {
              return (
                <span
                  key={tag}
                  className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px]"
                >
                  {tag}
                </span>
              );
            }
            return (
              <Link
                key={tag}
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    toolsPageTagAnalyticsEvent(),
                    toolsPageTagAnalyticsData(destination.params.tag, t.slug, total),
                  )
                }
                className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] hover:border-ink/30 hover:bg-surface-2 hover:text-ink"
              >
                {tag}
              </Link>
            );
          })}
        </div>
        {entryDestination ? (
          <Link
            to={entryDestination.to}
            params={entryDestination.params}
            onClick={trackOpen}
            className="inline-flex items-center gap-1 text-ink group-hover:underline"
          >
            Open <ArrowUpRight className="h-3 w-3" />
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function DisclosureBadge({ value }: { value: string }) {
  const tone =
    value === "sponsored" || value === "affiliate"
      ? "text-trust-review border-trust-review/40"
      : "text-trust-trusted border-trust-trusted/40";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${tone}`}
    >
      <BadgeCheck className="h-3 w-3" />
      {value.replace("_", " ")}
    </span>
  );
}
