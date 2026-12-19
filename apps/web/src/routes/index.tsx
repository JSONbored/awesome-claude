import { EXAMPLE_QUERIES, POPULAR_SEARCHES, REVIEW_WORKFLOW } from "@/lib/home-discovery";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Sparkles,
  ShieldCheck,
  GitBranch,
  Flame,
  Calendar,
  Bot,
  Server,
  BookOpen,
  Terminal,
  Cpu,
  Wrench,
  FileCode,
  Layers,
  Activity,
  Package,
} from "lucide-react";
import { CommandBar } from "@/components/command-bar";
import { HERO_CHIP, HERO_CHIP_ICON, HERO_CHIP_ROW, IntentChips } from "@/components/intent-chips";
import { cn } from "@/lib/utils";
import { ResourceCard } from "@/components/resource-card";
import { CountUp } from "@/components/count-up";
import { HeroStatusRow } from "@/components/hero-status-row";
import { HowItWorks } from "@/components/how-it-works";
import { AgentNativeStrip } from "@/components/agent-native-strip";
import { SponsorLine } from "@/components/sponsor-strip";
import { EcosystemPulse, type EcosystemPulseData } from "@/components/ecosystem-pulse";
import { trackEvent } from "@/lib/analytics";
import {
  homeBriefAnalyticsData,
  homeBriefAnalyticsEvent,
  homeBriefDestination,
  homeBrowseSearchDestination,
  homeCategorySelectAnalyticsData,
  homeCategorySelectAnalyticsEvent,
  homeCategorySelectDestination,
  homeCompareRailCtaAnalyticsData,
  homeCompareRailCtaAnalyticsEvent,
  homeCompareRailCtaDestination,
  homeContributeCtaAnalyticsData,
  homeContributeCtaAnalyticsEvent,
  homeContributeCtaDestination,
  homeHeroCtaAnalyticsData,
  homeHeroCtaAnalyticsEvent,
  homeHeroCtaDestination,
  homeHeroExampleSearchAnalyticsData,
  homeHeroExampleSearchAnalyticsEvent,
  homePopularSearchAnalyticsData,
  homePopularSearchAnalyticsEvent,
  homeRailCtaAnalyticsData,
  homeRailCtaAnalyticsEvent,
  homeRailCtaDestination,
  homeTrustStatAnalyticsData,
  homeTrustStatAnalyticsEvent,
  homeTrustStatDestination,
  type HomeContributeCtaId,
  type HomeTrustStatId,
} from "@/lib/home-page-cta-events";
import { useRecents } from "@/lib/recents";
import { useEffect, useRef, useState } from "react";
import { createServerFn } from "@tanstack/react-start";
import { CATEGORIES, type Category, type Entry } from "@/types/registry";
import { absoluteUrl } from "@/lib/seo";
import { filterRecentPulseEntries } from "@/lib/ecosystem-pulse-window";

// Home featured/brief/stats are computed server-side so the ~1 MB registry dataset stays out of
// the / route's client chunk (the dataset is dynamically imported inside this server handler only).
const loadHomeData = createServerFn({ method: "GET" }).handler(async () => {
  const { ENTRIES, BRIEF_ISSUES, REGISTRY_GENERATED_AT } = await import("@/data/entries");
  const { entryMatchesTrustSignal, search } = await import("@/data/search");
  const { CHANGELOG } = await import("@/data/changelog");
  const { CONTRIBUTORS, cardAttribution } = await import("@/data/contributors");
  const categoryCounts: Record<string, number> = {};
  for (const e of ENTRIES) categoryCounts[e.category] = (categoryCounts[e.category] ?? 0) + 1;
  const recentChangelog = filterRecentPulseEntries(CHANGELOG);
  const pulseCounts = recentChangelog.reduce(
    (acc, c) => {
      acc[c.kind] = (acc[c.kind] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );
  const sourceBacked = ENTRIES.filter((entry) => entryMatchesTrustSignal(entry, "source-backed"));
  const communityWorkflows = sourceBacked.filter(
    (entry) => entry.source !== "first-party" && entry.trust !== "blocked",
  );
  const reviewedMcp = communityWorkflows.filter(
    (entry) => entry.category === "mcp" && Boolean(entry.reviewed || entry.reviewedBy),
  );
  const compared = search({ sort: "popular" }, reviewedMcp).slice(0, 4);
  const recommended = search(
    { sort: "popular" },
    communityWorkflows.filter((entry) => !compared.includes(entry)),
  );
  const popular = recommended.slice(0, 6);
  const newest = search(
    { sort: "newest" },
    ENTRIES.filter((e) => e.submittedBy && e.trust !== "blocked"),
  ).slice(0, 4);
  return {
    stats: {
      total: ENTRIES.length,
      trusted: ENTRIES.filter((e) => e.trust === "trusted").length,
      sourceBacked: sourceBacked.length,
      reviewed: ENTRIES.filter((e) => e.reviewed).length,
      safetyNotes: ENTRIES.filter((e) => Boolean(e.safetyNotes)).length,
      privacyNotes: ENTRIES.filter((e) => Boolean(e.privacyNotes)).length,
    },
    popular,
    newest,
    attribution: cardAttribution([...popular, ...newest, ...compared]),
    sourceBackedEntries: compared,
    categoryCounts,
    registryGeneratedAt: REGISTRY_GENERATED_AT,
    brief: BRIEF_ISSUES[0] ?? null,
    pulse: {
      recent: recentChangelog.slice(0, 4).map((item) => ({
        ref: item.ref,
        kind: item.kind,
        category: item.category,
        title: item.title,
        date: item.date,
      })),
      topContributors: [...CONTRIBUTORS]
        .sort((a, b) => (b.acceptedCount ?? 0) - (a.acceptedCount ?? 0))
        .slice(0, 4)
        .map((contributor) => ({
          slug: contributor.slug,
          name: contributor.name,
          acceptedCount: contributor.acceptedCount,
        })),
      counts: pulseCounts,
    } satisfies EcosystemPulseData,
  };
});

const CATEGORY_ICONS: Partial<Record<Category, typeof Bot>> = {
  agents: Bot,
  mcp: Server,
  skills: Sparkles,
  commands: Terminal,
  hooks: Activity,
  rules: BookOpen,
  statuslines: Cpu,
  guides: FileCode,
  collections: Layers,
  tools: Wrench,
};

// Same card for og:image and twitter:image; the inputs are static.
const OG_IMAGE = absoluteUrl("/og-image.png");

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "HeyClaude — directory for Claude Code, MCP, agents, skills & hooks" },
      {
        name: "description",
        content:
          "Search, compare, and inspect trust on Claude Code MCP servers, skills, hooks, commands, agents, and tools. GitHub-native and source-backed.",
      },
      { property: "og:title", content: "HeyClaude — the directory for Claude workflows" },
      {
        property: "og:description",
        content:
          "Source-backed registry of MCP servers, agents, skills, hooks, commands, and rules, with safety and privacy notes before installing.",
      },
      { property: "og:url", content: absoluteUrl("/") },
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
    links: [{ rel: "canonical", href: absoluteUrl("/") }],
  }),
  loader: () => loadHomeData(),
  component: Home,
});

function Home() {
  const data = Route.useLoaderData();
  const popular = data.popular as Entry[];
  const newest = data.newest as Entry[];
  const sourceBacked = data.sourceBackedEntries as Entry[];
  const categoryCounts = data.categoryCounts as Record<string, number>;
  const pulse = data.pulse as EcosystemPulseData;
  const latestBrief = data.brief;
  const TOTAL = data.stats.total;
  const SOURCE_BACKED_COUNT = data.stats.sourceBacked;
  const REVIEWED_COUNT = data.stats.reviewed;
  const SAFETY_NOTES_COUNT = data.stats.safetyNotes;
  const PRIVACY_NOTES_COUNT = data.stats.privacyNotes;
  const REGISTRY_GENERATED_AT = data.registryGeneratedAt;
  const recents = useRecents();
  // Resolve recently-viewed entries from the dataset lazily (client-only, below the fold) so the
  // registry dataset stays out of the home route chunk.
  const recentsKey = recents.entries
    .slice(0, 3)
    .map((r) => `${r.category}/${r.slug}`)
    .join(",");
  const recentRail = useRef<HTMLDivElement>(null);
  const [recentEntries, setRecentEntries] = useState<
    Array<{ entry: Entry; attribution: import("@/lib/contributor-identity").EntryAttributionLinks }>
  >([]);
  useEffect(() => {
    const refs = recentsKey ? recentsKey.split(",") : [];
    if (refs.length === 0) {
      setRecentEntries([]);
      return;
    }
    let cancelled = false;
    const load = () =>
      void import("@/data/browse-source").then(({ entryByRef, entryAttributionLinks }) => {
        if (cancelled) return;
        setRecentEntries(
          refs
            .map((ref) => {
              const [category, slug] = ref.split("/");
              return entryByRef(category, slug);
            })
            .filter((e): e is Entry => !!e)
            .map((entry) => ({ entry, attribution: entryAttributionLinks(entry) })),
        );
      });
    // Resolve local history only when its rail approaches the viewport.
    const element = recentRail.current;
    let observer: IntersectionObserver | undefined;
    if (element && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        ([event]) => {
          if (!event?.isIntersecting) return;
          observer?.disconnect();
          load();
        },
        { rootMargin: "250px" },
      );
      observer.observe(element);
    } else load();
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [recentsKey]);

  return (
    // Phones order the sections so listings come before the stats and the explainer.
    <div className="max-sm:flex max-sm:flex-col">
      {/* Hero */}
      <section className="relative border-b border-border">
        <div className="grid-bg absolute inset-0 opacity-40" aria-hidden />
        <div className="relative mx-auto grid max-w-[1220px] items-center gap-8 px-4 py-9 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-14 lg:py-16">
          <div className="min-w-0">
            <HeroStatusRow
              resourceCount={TOTAL}
              reviewedCount={REVIEWED_COUNT}
              briefNumber={null}
              briefDate={latestBrief?.date ?? "this week"}
              indexedAt={REGISTRY_GENERATED_AT}
            />

            <h1
              className="mt-6 max-w-3xl font-display font-semibold leading-[1.02] tracking-[-0.03em] text-ink text-balance"
              style={{
                fontSize: "clamp(2.375rem, 1.25rem + 3.8vw, 4rem)",
                viewTransitionName: "hero-title",
              }}
            >
              Find tools <br className="min-[400px]:hidden" />
              for{" "}
              <span className="relative inline-block">
                <span className="relative z-10">Claude</span>
                <span
                  className="absolute inset-x-0 bottom-1 h-3 -skew-y-1 bg-accent/70"
                  aria-hidden
                />
              </span>
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-base text-ink-muted sm:text-lg">
              Find MCP servers, skills, hooks and agents. Compare setup, permissions and data
              sharing before you install.
            </p>

            <div className="mt-6 max-w-2xl sm:mt-8">
              <CommandBar size="lg" />
              {/* A phone gets the goals as a two-column grid of tiles, evened out by
                  the setup link; from sm up, two labeled rows of pills. */}
              <div className="mt-4 sm:grid sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-x-3 sm:gap-y-2">
                <p id="hero-goals" className="eyebrow hidden sm:block">
                  Goals
                </p>
                <IntentChips aria-labelledby="hero-goals" className={HERO_CHIP_ROW}>
                  {(() => {
                    const destination = homeHeroCtaDestination("setup-mcp");
                    if (!destination || !("params" in destination)) return null;
                    return (
                      <Link
                        to={destination.to}
                        params={destination.params}
                        onClick={() =>
                          trackEvent(
                            homeHeroCtaAnalyticsEvent(),
                            homeHeroCtaAnalyticsData("setup-mcp"),
                          )
                        }
                        className={cn(HERO_CHIP, "sm:hidden")}
                      >
                        <Server className={HERO_CHIP_ICON} aria-hidden />
                        <span className="truncate">Set up MCP</span>
                      </Link>
                    );
                  })()}
                </IntentChips>
                <p id="hero-examples" className="eyebrow hidden sm:block">
                  Try
                </p>
                <div
                  role="group"
                  aria-labelledby="hero-examples"
                  className="hidden sm:flex sm:flex-wrap sm:gap-1.5"
                >
                  {EXAMPLE_QUERIES.map((q, queryIndex) => {
                    const destination = homeBrowseSearchDestination(q);
                    if (!destination) return null;
                    return (
                      <Link
                        key={q}
                        to={destination.to}
                        search={destination.search}
                        onClick={() =>
                          trackEvent(
                            homeHeroExampleSearchAnalyticsEvent(),
                            homeHeroExampleSearchAnalyticsData(q.length, queryIndex),
                          )
                        }
                        className={cn(HERO_CHIP, "font-mono")}
                      >
                        {q}
                      </Link>
                    );
                  })}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm sm:mt-6">
                {(() => {
                  const destination = homeHeroCtaDestination("browse-all");
                  if (!destination) return null;
                  return (
                    <Link
                      to={destination.to}
                      onClick={() =>
                        trackEvent(
                          homeHeroCtaAnalyticsEvent(),
                          homeHeroCtaAnalyticsData("browse-all"),
                        )
                      }
                      className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-ink px-4 font-medium text-background hover:opacity-90 sm:h-9 sm:w-auto sm:rounded-md"
                    >
                      Browse all <ArrowRight className="h-4 w-4" />
                    </Link>
                  );
                })()}
                {(() => {
                  const destination = homeHeroCtaDestination("setup-mcp");
                  if (!destination || !("params" in destination)) return null;
                  return (
                    <Link
                      to={destination.to}
                      params={destination.params}
                      title="View the MCP setup snippet and config"
                      aria-label="Set up the HeyClaude MCP server inside Claude Code"
                      onClick={() =>
                        trackEvent(
                          homeHeroCtaAnalyticsEvent(),
                          homeHeroCtaAnalyticsData("setup-mcp"),
                        )
                      }
                      className="hidden h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-4 font-medium text-ink hover:bg-surface-2 sm:inline-flex"
                    >
                      <Server className="h-4 w-4" /> Set up MCP
                    </Link>
                  );
                })()}
                {(() => {
                  const destination = homeHeroCtaDestination("best");
                  if (!destination) return null;
                  return (
                    <Link
                      to={destination.to}
                      onClick={() =>
                        trackEvent(homeHeroCtaAnalyticsEvent(), homeHeroCtaAnalyticsData("best"))
                      }
                      className="hidden h-9 items-center gap-1.5 rounded-md px-2 font-medium text-ink-muted hover:text-ink sm:inline-flex"
                    >
                      Best of HeyClaude <ArrowRight className="h-4 w-4" />
                    </Link>
                  );
                })()}
              </div>
            </div>
          </div>
          <aside
            aria-label="Editor’s picks"
            className="relative min-w-0 rounded-2xl border border-border bg-surface shadow-sm"
          >
            <div className="border-b border-border px-5 py-5 sm:px-6">
              <div className="eyebrow flex items-center gap-2">
                <span className="size-2 rounded-full bg-accent ring-1 ring-ink/15" />
                Editor’s picks
              </div>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-ink">
                Review a pull request
              </h2>
            </div>
            <ol className="divide-y divide-border">
              {REVIEW_WORKFLOW.map(({ category, slug, name, reason }, index) => (
                <li key={slug}>
                  <Link
                    to="/entry/$category/$slug"
                    params={{ category, slug }}
                    onClick={() => trackEvent("home_editor_pick", { category, slug })}
                    className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-2 sm:px-6"
                  >
                    <span className="font-mono text-xs text-ink-subtle">0{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display font-semibold text-ink">{name}</span>
                      <span className="mt-1 block text-sm leading-5 text-ink-muted">{reason}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-ink-muted motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ol>
            <Link
              to="/brief"
              onClick={() => trackEvent(homeBriefAnalyticsEvent(), homeBriefAnalyticsData(null))}
              className="flex items-center justify-between gap-2 rounded-b-2xl border-t border-border bg-surface-2 px-5 py-4 text-sm font-medium text-ink hover:underline sm:px-6"
            >
              Get the Weekly Brief <ArrowRight className="size-4 shrink-0" />
            </Link>
          </aside>
        </div>
      </section>

      <SponsorLine bleed className="mx-auto w-full max-w-page px-4 py-4 sm:px-6" />

      {/* Trust strip — moved up under hero */}
      <section className="mx-auto w-full max-w-page px-4 py-8 max-sm:order-5 max-sm:py-4 sm:px-6">
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-5">
          {(
            [
              {
                icon: Layers,
                label: "Resources",
                value: TOTAL,
                hint: "indexed listings",
                statId: "resources" as const,
              },
              {
                icon: GitBranch,
                label: "Source-backed",
                value: SOURCE_BACKED_COUNT,
                hint: "repo verified",
                statId: "source-backed" as const,
              },
              {
                icon: ShieldCheck,
                label: "Safety notes",
                value: SAFETY_NOTES_COUNT,
                hint: "what it can touch",
                statId: "safety-notes" as const,
                wideOnly: true,
              },
              {
                icon: Sparkles,
                label: "Privacy notes",
                value: PRIVACY_NOTES_COUNT,
                hint: "what it sends where",
                statId: "privacy-notes" as const,
                wideOnly: true,
              },
              {
                icon: Package,
                label: "Categories",
                value: CATEGORIES.length,
                hint: "surfaces indexed",
                statId: "categories" as const,
              },
            ] as const
          ).map((stat) => {
            const destination = homeTrustStatDestination(stat.statId);
            return (
              <TrustStat
                key={stat.statId}
                icon={stat.icon}
                label={stat.label}
                value={stat.value}
                hint={stat.hint}
                to={destination?.to}
                search={destination?.search}
                statId={stat.statId}
                wideOnly={"wideOnly" in stat}
              />
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <HowItWorks className="max-sm:order-6" />

      {/* Category shortcuts — Claude-native primary */}
      <section className="mx-auto w-full max-w-page px-4 py-6 max-sm:order-1 max-sm:pb-1 max-sm:pt-5 sm:px-6">
        <div className="max-sm:hidden">
          <RailHeader
            eyebrow="Categories"
            title="Browse by surface"
            ctaLabel="All categories"
            railId="categories"
          />
        </div>
        <div className="stagger-children max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden max-sm:-mx-4 max-sm:flex max-sm:gap-2 max-sm:overflow-x-auto max-sm:px-4 sm:mt-6 sm:grid sm:grid-cols-3 sm:gap-px sm:overflow-hidden sm:rounded-xl sm:border sm:border-border sm:bg-border lg:grid-cols-5">
          {CATEGORIES.map((c) => {
            const count = categoryCounts[c.id] ?? 0;
            const Icon = CATEGORY_ICONS[c.id] ?? Sparkles;
            const destination = homeCategorySelectDestination(c.id);
            if (!destination) return null;
            return (
              <Link
                key={c.id}
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    homeCategorySelectAnalyticsEvent(),
                    homeCategorySelectAnalyticsData(c.id, count),
                  )
                }
                className="group hover-lift relative flex bg-surface hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 max-sm:shrink-0 max-sm:flex-row-reverse max-sm:items-center max-sm:gap-1.5 max-sm:rounded-full max-sm:border max-sm:border-border max-sm:px-3 max-sm:py-2 sm:flex-col sm:gap-1 sm:p-4"
              >
                <div className="flex items-center justify-between">
                  <Icon className="h-3.5 w-3.5 text-ink-muted transition-colors duration-200 ease-out group-hover:text-ink-hover max-sm:hidden" />
                  <span className="font-mono text-xs text-ink-subtle tabular-nums">{count}</span>
                </div>
                <div className="whitespace-nowrap font-display text-sm font-semibold text-ink sm:mt-3">
                  {c.label}
                </div>
                <div className="line-clamp-2 text-xs text-ink-muted max-sm:hidden">{c.blurb}</div>
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 w-px origin-bottom scale-y-0 bg-accent transition-transform duration-200 group-hover:scale-y-100 max-sm:hidden"
                />
              </Link>
            );
          })}
        </div>
      </section>

      {recentsKey && <div ref={recentRail} aria-hidden />}
      {recentEntries.length > 0 && (
        <section className="mx-auto w-full max-w-page px-4 py-6 max-sm:order-2 sm:px-6">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <div className="eyebrow">Recently viewed</div>
            {(() => {
              const destination = homeRailCtaDestination("recent");
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  onClick={() =>
                    trackEvent(
                      homeRailCtaAnalyticsEvent(),
                      homeRailCtaAnalyticsData("recent", destination.to),
                    )
                  }
                  className="text-xs text-ink-muted hover:text-ink"
                >
                  Browse all →
                </Link>
              );
            })()}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentEntries.map(({ entry: e, attribution }) => (
              <ResourceCard
                key={`${e.category}/${e.slug}`}
                entry={e}
                variant="grid"
                analyticsSurface="home-recent"
                attribution={attribution}
              />
            ))}
          </div>
        </section>
      )}

      {/* Popular */}
      <section className="mx-auto w-full max-w-page px-4 py-6 max-sm:order-3 sm:px-6">
        <RailHeader eyebrow="Source-backed" title="Top listings" icon={Flame} railId="popular" />
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs max-sm:hidden">
          <span className="eyebrow mr-1">Suggested searches</span>
          {POPULAR_SEARCHES.map((q, queryIndex) => {
            const destination = homeBrowseSearchDestination(q);
            if (!destination) return null;
            return (
              <Link
                key={q}
                to={destination.to}
                search={destination.search}
                onClick={() =>
                  trackEvent(
                    homePopularSearchAnalyticsEvent(),
                    homePopularSearchAnalyticsData(q.length, queryIndex),
                  )
                }
                className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-ink-muted hover:border-border-strong hover:text-ink"
              >
                {q}
              </Link>
            );
          })}
        </div>
        <div className="mt-4 grid gap-4 stagger-children max-sm:gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {popular.map((e) => (
            <ResourceCard
              key={`${e.category}/${e.slug}`}
              entry={e}
              variant="grid"
              attribution={data.attribution[`${e.category}/${e.slug}`]}
              analyticsSurface="home-popular"
            />
          ))}
        </div>
      </section>

      {/* Compare-ready rail (was: source-backed dup) */}
      <section className="mx-auto w-full max-w-page px-4 py-12 max-sm:order-7 max-sm:py-6 sm:px-6">
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex items-start gap-2">
              <GitBranch className="mt-0.5 h-4 w-4 text-ink-muted" />
              <div>
                <div className="eyebrow">Compare side-by-side</div>
                <div className="mt-0.5 text-xs text-ink-subtle">
                  Source-backed MCP servers with reviewed listings
                </div>
              </div>
            </div>
            {(() => {
              const compareIds = sourceBacked.map((e) => `${e.category}/${e.slug}`).join(",");
              const destination = homeCompareRailCtaDestination("open-compare", compareIds);
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  search={"search" in destination ? destination.search : undefined}
                  onClick={() =>
                    trackEvent(
                      homeCompareRailCtaAnalyticsEvent(),
                      homeCompareRailCtaAnalyticsData("open-compare", sourceBacked.length),
                    )
                  }
                  className="text-xs text-ink-muted hover:text-ink"
                >
                  Open in compare →
                </Link>
              );
            })()}
          </div>
          <div className="divide-y divide-border">
            {sourceBacked.map((e) => (
              <ResourceCard
                key={`${e.category}/${e.slug}`}
                entry={e}
                attribution={data.attribution[`${e.category}/${e.slug}`]}
                analyticsSurface="home-compare-rail"
              />
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-border bg-surface-2 px-5 py-3 text-xs text-ink-muted">
            <span>Pick any 4 to see install, trust, source, and platforms in one table.</span>
            {(() => {
              const destination = homeCompareRailCtaDestination("build-comparison");
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  onClick={() =>
                    trackEvent(
                      homeCompareRailCtaAnalyticsEvent(),
                      homeCompareRailCtaAnalyticsData("build-comparison", sourceBacked.length),
                    )
                  }
                  className="story-link font-medium text-ink"
                >
                  Build a comparison →
                </Link>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Agent-native */}
      <AgentNativeStrip className="max-sm:order-8" />

      {/* Two-up: new + pulse */}
      <section className="mx-auto grid w-full max-w-page gap-8 px-4 py-6 max-sm:order-4 sm:px-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RailHeader
            eyebrow="From the community"
            title="Just added"
            icon={Sparkles}
            ctaLabel="Browse all"
            railId="newest"
          />
          <div className="mt-4 grid gap-4 max-sm:gap-2.5 sm:grid-cols-2">
            {newest.map((e) => (
              <ResourceCard
                key={`${e.category}/${e.slug}`}
                entry={e}
                variant="grid"
                attribution={data.attribution[`${e.category}/${e.slug}`]}
                analyticsSurface="home-newest"
              />
            ))}
          </div>
          {latestBrief &&
            (() => {
              const destination = homeBriefDestination("brief");
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  onClick={() =>
                    trackEvent(homeBriefAnalyticsEvent(), homeBriefAnalyticsData(null))
                  }
                  className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4 hover:bg-surface-2"
                >
                  <div className="flex items-center gap-3">
                    <Calendar className="h-4 w-4 text-ink-muted" />
                    <div>
                      <div className="text-xs text-ink-subtle">
                        Weekly Brief · new in the directory · {latestBrief.date}
                      </div>
                      <div className="font-display text-sm font-semibold text-ink">
                        {latestBrief.title}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs text-ink-muted">Read →</span>
                </Link>
              );
            })()}
        </div>
        <aside>
          <EcosystemPulse data={pulse} />
        </aside>
      </section>

      {/* CTA */}
      <section className="mx-auto w-full max-w-page px-4 py-16 max-sm:order-9 max-sm:py-8 sm:px-6">
        <div className="relative overflow-hidden rounded-xl border border-border bg-ink p-8 text-background">
          <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-accent/60" />
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="eyebrow text-background/60">Contribute</div>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight">
                Built something worth pinning?
              </h2>
              <p className="mt-2 max-w-md text-sm text-background/70">
                Free and paid tools are welcome. Show a useful Claude workflow, link the source and
                explain any costs, permissions or risks.
              </p>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-wider text-background/50">
                Free listing · one pull request · maintainer review
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  {
                    ctaId: "submit" as const,
                    className:
                      "inline-flex h-10 items-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink hover:opacity-90",
                    children: (
                      <>
                        Submit a resource <ArrowRight className="h-4 w-4" />
                      </>
                    ),
                  },
                  {
                    ctaId: "claim" as const,
                    className:
                      "inline-flex h-10 items-center rounded-md border border-background/20 px-4 text-sm font-medium hover:bg-background/10",
                    children: <>Update a listing</>,
                  },
                  {
                    ctaId: "api-docs" as const,
                    className:
                      "inline-flex h-10 items-center rounded-md border border-transparent px-2 text-sm font-medium text-background/70 hover:text-background",
                    children: <>Submission spec →</>,
                  },
                ] as const
              ).map((cta) => {
                const destination = homeContributeCtaDestination(cta.ctaId);
                if (!destination) return null;
                return (
                  <Link
                    key={cta.ctaId}
                    to={destination.to}
                    onClick={() =>
                      trackEvent(
                        homeContributeCtaAnalyticsEvent(),
                        homeContributeCtaAnalyticsData(cta.ctaId as HomeContributeCtaId),
                      )
                    }
                    className={cta.className}
                  >
                    {cta.children}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function RailHeader({
  eyebrow,
  title,
  ctaLabel = "See all",
  icon: Icon,
  railId,
}: {
  eyebrow: string;
  title: string;
  ctaLabel?: string;
  icon?: React.ElementType;
  railId: string;
}) {
  const destination = homeRailCtaDestination(railId);
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="eyebrow flex items-center gap-1.5">
          {Icon ? <Icon className="h-3 w-3" /> : null}
          {eyebrow}
        </div>
        <h2 className="mt-1 h-display-2 text-ink text-balance">{title}</h2>
      </div>
      {destination && (
        <Link
          to={destination.to}
          onClick={() => {
            trackEvent(
              homeRailCtaAnalyticsEvent(),
              homeRailCtaAnalyticsData(railId, destination.to),
            );
          }}
          className="shrink-0 whitespace-nowrap text-sm text-ink-muted hover:text-ink"
        >
          {ctaLabel} →
        </Link>
      )}
    </div>
  );
}

function TrustStat({
  icon: Icon,
  label,
  value,
  hint,
  to,
  search,
  statId,
  wideOnly = false,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  hint?: string;
  to?: string;
  search?: Record<string, string>;
  statId?: HomeTrustStatId;
  /** Left out of the three-figure strip a phone shows. */
  wideOnly?: boolean;
}) {
  const inner = (
    <>
      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 max-sm:hidden">
        <Icon className="h-4 w-4 text-ink" />
      </div>
      <div className="min-w-0">
        <div className="font-display text-2xl font-semibold tabular-nums leading-none text-ink max-sm:text-lg">
          <CountUp value={value} />
        </div>
        <div className="mt-1 text-xs text-ink-muted">{label}</div>
        {hint && (
          <div className="text-[10px] font-mono uppercase tracking-wider text-ink-subtle max-sm:hidden">
            {hint}
          </div>
        )}
      </div>
    </>
  );
  const cls = cn(
    "flex items-center gap-3 bg-surface p-5 transition-colors duration-200 ease-out hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 max-sm:justify-center max-sm:px-2 max-sm:py-3 max-sm:text-center",
    wideOnly && "max-sm:hidden",
  );
  if (to) {
    return (
      <Link
        to={to}
        search={search as never}
        onClick={() => {
          if (!statId) return;
          trackEvent(homeTrustStatAnalyticsEvent(), homeTrustStatAnalyticsData(statId));
        }}
        className={cls}
      >
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}
