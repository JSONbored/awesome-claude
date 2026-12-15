import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { PageContainer } from "@/components/page-container";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript, itemListScript } from "@/lib/seo-jsonld";
import { createServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ArrowUpRight, Search, X } from "lucide-react";
import type { JobListing, JobTier } from "@/types/registry";
import { normalizeJobListing } from "@/lib/job-listing-lib";
import { safeErrorMessage } from "@/lib/safe-error-message-lib";
import { cn } from "@/lib/utils";
import { JobCard } from "@/components/job-card";
import { compensationSortValue, isFresh, relativePosted, sortJobs } from "@/lib/jobs-utils";
import {
  cardLabels,
  companyCounts,
  familyCounts,
  latestVerifiedAt,
  matchesFamily,
  splitByFreshness,
} from "@/lib/jobs-board-lib";
import { jobsEmptyStateSuggestions } from "@/lib/jobs-empty-state-lib";
import { trackEvent } from "@/lib/analytics";
import {
  jobsErrorRetryAnalyticsData,
  jobsErrorRetryAnalyticsEvent,
  jobsIndexFilterClearAnalyticsData,
  jobsIndexFilterClearAnalyticsEvent,
  jobsIndexFilterSelectAnalyticsData,
  jobsIndexFilterSelectAnalyticsEvent,
  jobsIndexJobAnalyticsData,
  jobsIndexJobAnalyticsEvent,
  jobsIndexPostAnalyticsData,
  jobsIndexPostAnalyticsEvent,
  jobsIndexSortSelectAnalyticsData,
  jobsIndexSortSelectAnalyticsEvent,
  jobsIndexPostDestination,
  type JobsIndexFilterAxis,
} from "@/lib/jobs-hub-cta-events";
import { NewsletterInline } from "@/components/newsletter-inline";
import type { ErrorComponentProps } from "@tanstack/react-router";

const loadPublicJobs = createServerFn({ method: "GET" }).handler(async () => {
  const { buildPublicJobsIndex, getJobs } = await import("@/lib/jobs");
  return buildPublicJobsIndex(await getJobs()).entries;
});

type RemoteFilter = "all" | "remote" | "onsite";
type SortMode = "default" | "newest" | "salary";

const defaultSearch = {
  q: "",
  tier: "all" as const,
  remote: "all" as const,
  type: "all",
  freshOnly: false,
  featuredOnly: false,
  sortMode: "default" as const,
  family: "all",
  company: "all",
};

const searchBool = z
  .union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("1"), z.literal("0")])
  .transform((value) => value === true || value === "true" || value === "1")
  .catch(false);

const jobsSearchSchema = z.object({
  q: z.string().catch(defaultSearch.q).default(defaultSearch.q),
  tier: z
    .enum(["all", "featured", "sponsored", "standard", "free"])
    .catch(defaultSearch.tier)
    .default(defaultSearch.tier),
  remote: z
    .enum(["all", "remote", "onsite"])
    .catch(defaultSearch.remote)
    .default(defaultSearch.remote),
  type: z.string().catch(defaultSearch.type).default(defaultSearch.type),
  freshOnly: searchBool.default(defaultSearch.freshOnly),
  featuredOnly: searchBool.default(defaultSearch.featuredOnly),
  sortMode: z
    .enum(["default", "newest", "salary"])
    .catch(defaultSearch.sortMode)
    .default(defaultSearch.sortMode),
  family: z.string().max(40).catch(defaultSearch.family).default(defaultSearch.family),
  company: z.string().max(120).catch(defaultSearch.company).default(defaultSearch.company),
});

export const Route = createFileRoute("/jobs/")({
  validateSearch: jobsSearchSchema,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  loader: async () => {
    return {
      jobs: (await loadPublicJobs()).map(normalizeJobListing).filter((job) => job.slug),
    };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: "Claude, MCP & AI agent jobs — HeyClaude" },
      {
        name: "description",
        content: `${loaderData?.jobs.length ? `${loaderData.jobs.length} open roles` : "Open roles"} building with Claude, MCP and AI agents, checked daily against each employer's own job board.`,
      },
      { property: "og:title", content: "Claude, MCP & AI agent jobs" },
      {
        property: "og:description",
        content:
          "Agent, applied AI, forward deployed and DevRel roles, checked daily against each employer's job board.",
      },
      { property: "og:url", content: absoluteUrl("/jobs") },
    ],
    links: [
      { rel: "canonical", href: absoluteUrl("/jobs") },
      {
        rel: "preload",
        as: "fetch",
        href: "/api/jobs?limit=100&offset=0",
        crossOrigin: "anonymous",
      },
    ],
    scripts: [
      breadcrumbScript([
        { name: "Directory", path: "/browse" },
        { name: "Jobs", path: "/jobs" },
      ]),
      itemListScript(
        (loaderData?.jobs ?? []).map((job) => ({
          name: `${job.title} at ${job.company}`,
          path: `/jobs/${job.slug}`,
        })),
        { name: "Claude, MCP & AI agent jobs" },
      ),
    ],
  }),
  errorComponent: ({ error, reset }: ErrorComponentProps) => (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="font-display text-2xl text-ink">Couldn't load jobs</h1>
      <p className="mt-2 text-sm text-ink-muted">
        {safeErrorMessage(
          error instanceof Error ? error.message : undefined,
          "We couldn't load the job board right now. Please try again.",
        )}
      </p>
      <button
        onClick={() => {
          trackEvent(jobsErrorRetryAnalyticsEvent(), jobsErrorRetryAnalyticsData("jobs-index"));
          reset();
        }}
        className="mt-4 rounded-md border border-border px-4 py-2 text-sm"
      >
        Try again
      </button>
    </div>
  ),
  component: JobsPage,
});

type JobsFilterState = {
  q: string;
  tier: JobTier | "all";
  remote: RemoteFilter;
  type: string;
  freshOnly: boolean;
  featuredOnly: boolean;
  family: string;
  company: string;
};

function matchesFilters(j: JobListing, f: JobsFilterState) {
  if (f.tier !== "all" && j.tier !== f.tier) return false;
  if (f.remote === "remote" && !j.isRemote) return false;
  if (f.remote === "onsite" && j.isRemote) return false;
  if (f.type !== "all" && j.type !== f.type) return false;
  if (f.freshOnly && !isFresh(j.postedAt)) return false;
  if (f.featuredOnly && j.tier !== "featured" && j.tier !== "sponsored") return false;
  if (!matchesFamily(j, f.family)) return false;
  if (f.company !== "all" && j.company !== f.company) return false;
  if (!f.q) return true;
  const blob = [j.title, j.company, j.location, j.description, j.type, j.labels?.join(" ")]
    .join(" ")
    .toLowerCase();
  return blob.includes(f.q.toLowerCase());
}

function activeJobsFilterCount(filters: JobsFilterState): number {
  let count = 0;
  if (filters.q) count++;
  if (filters.tier !== "all") count++;
  if (filters.remote !== "all") count++;
  if (filters.type !== "all") count++;
  if (filters.freshOnly) count++;
  if (filters.featuredOnly) count++;
  if (filters.family !== "all") count++;
  if (filters.company !== "all") count++;
  return count;
}

/** Reads every page of the public jobs API; the board can hold more roles than one page. */
async function fetchAllJobs(signal: AbortSignal) {
  const entries: Array<Partial<JobListing> & Record<string, unknown>> = [];
  for (let offset = 0, page = 0; page < 10; page++) {
    const response = await fetch(`/api/jobs?limit=100&offset=${offset}`, {
      headers: { accept: "application/json" },
      signal,
    });
    if (!response.ok) throw new Error(`jobs API returned ${response.status}`);
    const payload = (await response.json()) as {
      entries?: Array<Partial<JobListing> & Record<string, unknown>>;
      nextOffset?: number | null;
    };
    if (!Array.isArray(payload.entries)) throw new Error("Missing job listings");
    entries.push(...payload.entries);
    if (typeof payload.nextOffset !== "number") break;
    offset = payload.nextOffset;
  }
  return entries;
}

function JobsPage() {
  const loaderData = Route.useLoaderData();
  const sp = Route.useSearch();
  const navigate = Route.useNavigate();
  const [jobs, setJobs] = useState<JobListing[]>(loaderData.jobs);
  const [jobsState, setJobsState] = useState<"loading" | "ready" | "error">(
    loaderData.jobs.length ? "ready" : "loading",
  );
  const [jobRequest, setJobRequest] = useState(0);
  const [showAllCompanies, setShowAllCompanies] = useState(false);
  const showCounts = jobs.length > 0 || jobsState === "ready";
  // Debounce free-text query: local state drives the input; URL updates 250ms after idle (#5711).
  const [qInput, setQInput] = useState(sp.q);
  // Follow back/forward and cleared filters: adopt a new URL query during render
  // rather than in an effect, so the input never renders one stale frame.
  const [syncedQ, setSyncedQ] = useState(sp.q);
  if (sp.q !== syncedQ) {
    setSyncedQ(sp.q);
    setQInput(sp.q);
  }
  useEffect(() => {
    if (qInput === sp.q) return;
    const t = window.setTimeout(() => {
      navigate({ search: (prev: typeof sp) => ({ ...prev, q: qInput }), replace: true });
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput]);

  const q = sp.q;
  const tier = sp.tier;
  const remote = sp.remote;
  const type = sp.type;
  const freshOnly = sp.freshOnly;
  const featuredOnly = sp.featuredOnly;
  const sortMode = sp.sortMode;
  const family = sp.family;
  const company = sp.company;

  const setFilters = useCallback(
    (patch: Partial<typeof sp>) => {
      navigate({ search: (prev: typeof sp) => ({ ...prev, ...patch }) });
    },
    [navigate],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchAllJobs(controller.signal)
      .then((entries) => {
        if (controller.signal.aborted) return;
        setJobs(entries.map(normalizeJobListing).filter((job) => job.slug));
        setJobsState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setJobsState("error");
      });
    return () => controller.abort();
  }, [jobRequest]);

  const allTypes = useMemo(() => Array.from(new Set(jobs.map((j) => j.type))).sort(), [jobs]);
  const families = useMemo(() => familyCounts(jobs), [jobs]);
  const companies = useMemo(() => companyCounts(jobs), [jobs]);
  const verifiedAt = useMemo(() => latestVerifiedAt(jobs), [jobs]);

  const filterState = useMemo<JobsFilterState>(
    () => ({ q, tier, remote, type, freshOnly, featuredOnly, family, company }),
    [q, tier, remote, type, freshOnly, featuredOnly, family, company],
  );

  const filtered = useMemo(
    () => jobs.filter((j) => matchesFilters(j, filterState)),
    [jobs, filterState],
  );

  const sorted = useMemo(() => {
    if (sortMode === "newest") {
      return [...filtered].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    }
    if (sortMode === "salary") {
      return [...filtered].sort(
        (a, b) => compensationSortValue(b.compensation) - compensationSortValue(a.compensation),
      );
    }
    return sortJobs(filtered);
  }, [filtered, sortMode]);

  const counts = useMemo(() => {
    const base = (extra: (j: JobListing) => boolean) => jobs.filter(extra).length;
    return {
      total: jobs.length,
      remote: base((j) => !!j.isRemote),
      fresh: base((j) => isFresh(j.postedAt)),
      featured: base((j) => j.tier === "featured" || j.tier === "sponsored"),
      paid: base((j) => j.tier !== "free"),
      byTier: {
        featured: base((j) => j.tier === "featured"),
        standard: base((j) => j.tier === "standard"),
        free: base((j) => j.tier === "free"),
      },
    };
  }, [jobs]);

  const hasFilters = activeJobsFilterCount(filterState) > 0;
  // Grouping reads as "what's new" only on the unfiltered default view; any
  // filter or explicit sort turns the board into one ranked result list.
  const grouped = !hasFilters && sortMode === "default";
  const sections = useMemo(() => {
    if (!grouped)
      return [{ id: "results", label: hasFilters ? "Results" : "All roles", jobs: sorted }];
    const { fresh, earlier } = splitByFreshness(sorted);
    return [
      { id: "fresh", label: "Posted this week", jobs: fresh },
      { id: "earlier", label: fresh.length ? "Still open" : "All roles", jobs: earlier },
    ].filter((section) => section.jobs.length > 0);
  }, [grouped, hasFilters, sorted]);

  const countForFilters = useCallback(
    (slice: Partial<JobsFilterState>) =>
      jobs.filter((j) => matchesFilters(j, { ...filterState, ...slice })).length,
    [filterState, jobs],
  );

  // Per-filter "relax this to see N roles" suggestions for the zero-result state.
  // RESET values from the lib are all valid filter values, so the cast is safe.
  const emptySuggestions = useMemo(
    () =>
      hasFilters
        ? jobsEmptyStateSuggestions(filterState, (slice) =>
            countForFilters(slice as Partial<JobsFilterState>),
          )
        : [],
    [hasFilters, filterState, countForFilters],
  );

  const onFilterSelect = useCallback(
    (
      axis: JobsIndexFilterAxis,
      value: string,
      active: boolean,
      slice: Partial<JobsFilterState>,
    ) => {
      trackEvent(
        jobsIndexFilterSelectAnalyticsEvent(),
        jobsIndexFilterSelectAnalyticsData(
          axis,
          value,
          active,
          countForFilters(slice),
          jobs.length,
        ),
      );
    },
    [countForFilters, jobs.length],
  );

  const onTierFilter = useCallback(
    (value: string) => {
      const next = value as JobTier | "all";
      if (next === tier) return;
      onFilterSelect("tier", next, next !== "all", { tier: next });
      setFilters({ tier: next });
    },
    [onFilterSelect, setFilters, tier],
  );

  const onRemoteFilter = useCallback(
    (value: string) => {
      const next = value as RemoteFilter;
      if (next === remote) return;
      onFilterSelect("remote", next, next !== "all", { remote: next });
      setFilters({ remote: next });
    },
    [onFilterSelect, remote, setFilters],
  );

  const onTypeFilter = useCallback(
    (value: string) => {
      if (value === type) return;
      onFilterSelect("type", value, value !== "all", { type: value });
      setFilters({ type: value });
    },
    [onFilterSelect, setFilters, type],
  );

  const onFamilyFilter = useCallback(
    (value: string) => {
      const next = value === family ? "all" : value;
      onFilterSelect("family", next, next !== "all", { family: next });
      setFilters({ family: next });
    },
    [family, onFilterSelect, setFilters],
  );

  const onCompanyFilter = useCallback(
    (value: string) => {
      const next = value === company ? "all" : value;
      // Company names stay out of analytics; the event records only that one was chosen.
      onFilterSelect("company", next === "all" ? "all" : "selected", next !== "all", {
        company: next,
      });
      setFilters({ company: next });
    },
    [company, onFilterSelect, setFilters],
  );

  const onFreshToggle = useCallback(() => {
    const next = !freshOnly;
    onFilterSelect("fresh", next ? "on" : "off", next, { freshOnly: next });
    setFilters({ freshOnly: next });
  }, [freshOnly, onFilterSelect, setFilters]);

  const onFeaturedToggle = useCallback(() => {
    const next = !featuredOnly;
    onFilterSelect("featured", next ? "on" : "off", next, { featuredOnly: next });
    setFilters({ featuredOnly: next });
  }, [featuredOnly, onFilterSelect, setFilters]);

  const onSortSelect = useCallback(
    (value: SortMode) => {
      if (value === sortMode) return;
      trackEvent(
        jobsIndexSortSelectAnalyticsEvent(),
        jobsIndexSortSelectAnalyticsData(value, filtered.length, jobs.length),
      );
      setFilters({ sortMode: value });
    },
    [filtered.length, jobs.length, setFilters, sortMode],
  );

  const onClearFilters = useCallback(() => {
    trackEvent(
      jobsIndexFilterClearAnalyticsEvent(),
      jobsIndexFilterClearAnalyticsData(
        activeJobsFilterCount(filterState),
        jobs.length,
        jobs.length,
      ),
    );
    setFilters({
      q: "",
      tier: "all",
      remote: "all",
      type: "all",
      freshOnly: false,
      featuredOnly: false,
      family: "all",
      company: "all",
    });
    setQInput("");
  }, [filterState, jobs.length, setFilters]);

  const postDestination = jobsIndexPostDestination("post");
  const loading = jobsState === "loading" && jobs.length === 0;
  const visibleCompanies = showAllCompanies ? companies : companies.slice(0, 12);
  let rowIndex = -1;

  return (
    <PageContainer>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">
            Hiring
            {verifiedAt && (
              <span className="ml-3 text-ink-muted">Checked {relativePosted(verifiedAt)}</span>
            )}
          </div>
          <h1 className="mt-2 h-display-1 text-ink text-balance">
            Jobs for Claude and AI agent developers
          </h1>
          <p className="mt-2 max-w-2xl text-ink-muted">
            Explore engineering, applied AI and developer relations roles. We check each listing
            daily and link directly to the employer.
          </p>
          {(showCounts || loading) && (
            <div className="mt-4" aria-busy={loading}>
              <dl className="grid grid-cols-4 gap-2 sm:flex sm:gap-7">
                {[
                  ["Open roles", counts.total],
                  ["Companies", companies.length],
                  ["This week", counts.fresh],
                  ["Remote", counts.remote],
                ].map(([label, count]) => (
                  <div key={label} className="flex flex-col-reverse gap-0.5">
                    <dt className="text-[11px] text-ink-muted sm:text-xs">{label}</dt>
                    <dd className="font-display text-xl font-semibold tabular-nums text-ink">
                      {loading ? "–" : count}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
        {postDestination ? (
          <Link
            to={postDestination.to}
            onClick={() =>
              trackEvent(
                jobsIndexPostAnalyticsEvent(),
                jobsIndexPostAnalyticsData(jobs.length, "header"),
              )
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            Post a role <ArrowUpRight className="h-4 w-4" />
          </Link>
        ) : null}
      </div>

      {/* Sticky filter bar */}
      <div className="sticky top-14 z-20 -mx-4 mt-6 bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="rounded-xl border border-border bg-surface p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
              <input
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder="Search title, company, location…"
                aria-label="Search jobs by title, company, or location"
                className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <Segmented
              label="Location"
              options={[
                { id: "all", label: "Anywhere" },
                { id: "remote", label: "Remote" },
                { id: "onsite", label: "Onsite" },
              ]}
              value={remote}
              onChange={onRemoteFilter}
            />
            {counts.paid > 0 ? (
              <Segmented
                label="Listing tier"
                options={[
                  { id: "all", label: "All" },
                  ...(counts.byTier.featured
                    ? [{ id: "featured", label: `Featured · ${counts.byTier.featured}` }]
                    : []),
                  ...(counts.byTier.standard
                    ? [{ id: "standard", label: `Standard · ${counts.byTier.standard}` }]
                    : []),
                  { id: "free", label: `Community · ${counts.byTier.free}` },
                ]}
                value={tier}
                onChange={onTierFilter}
              />
            ) : null}
            {loading || allTypes.length > 1 ? (
              <select
                disabled={loading}
                value={type}
                onChange={(e) => onTypeFilter(e.target.value)}
                aria-label="Filter by job type"
                className="h-9 min-w-24 rounded-md border border-border bg-background px-2 text-xs text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                <option value="all">Any type</option>
                {allTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            ) : null}
            <button
              type="button"
              onClick={onFreshToggle}
              aria-pressed={freshOnly}
              className={cn(
                "h-9 rounded-md border px-2.5 text-xs font-medium transition-colors duration-200 ease-out",
                freshOnly
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-border bg-background text-ink-muted hover:text-ink",
              )}
            >
              This week
            </button>
            {counts.featured > 0 ? (
              <button
                type="button"
                onClick={onFeaturedToggle}
                aria-pressed={featuredOnly}
                className={cn(
                  "h-9 rounded-md border px-2.5 text-xs font-medium transition-colors duration-200 ease-out",
                  featuredOnly
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-border bg-background text-ink-muted hover:text-ink",
                )}
              >
                Featured only · {counts.featured}
              </button>
            ) : null}
            <label className="ml-auto flex items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-ink-subtle">Sort</span>
              <select
                value={sortMode}
                onChange={(e) => onSortSelect(e.target.value as SortMode)}
                className="h-9 rounded-md border border-border bg-background px-2 text-xs text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                <option value="default">
                  {counts.paid > 0 ? "Featured first" : "Recommended"}
                </option>
                <option value="newest">Newest</option>
                <option value="salary">Salary</option>
              </select>
            </label>
            {hasFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs text-ink-muted hover:text-ink"
              >
                <X className="h-3 w-3" /> Clear
              </button>
            )}
          </div>
          {loading ? (
            <div aria-hidden className="mt-2 flex h-7 gap-2">
              {[1, 2, 3].map((id) => (
                <span key={id} className="w-24 rounded-full bg-surface-2" />
              ))}
            </div>
          ) : families.length > 0 ? (
            <div
              role="group"
              aria-label="Role family"
              className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]"
            >
              {families.map((item) => {
                const active = family === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onFamilyFilter(item.id)}
                    aria-pressed={active}
                    className={cn(
                      "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors duration-200 ease-out",
                      active
                        ? "border-ink bg-ink text-background"
                        : "border-border bg-background text-ink-muted hover:border-ink/30 hover:text-ink",
                    )}
                  >
                    {item.label}{" "}
                    <span className="font-mono text-[10px] opacity-70">{item.count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section className="min-w-0">
          {company !== "all" ? (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-2.5 text-sm">
              <span className="text-ink-muted">
                Roles at <span className="font-medium text-ink">{company}</span>
              </span>
              <button
                type="button"
                onClick={() => onCompanyFilter(company)}
                className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
              >
                <X className="h-3 w-3" /> All companies
              </button>
            </div>
          ) : null}

          <div className="space-y-8">
            {sections.map((section) => (
              <div key={section.id}>
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="eyebrow">{section.label}</h2>
                  {showCounts ? (
                    <span className="font-mono text-xs text-ink-subtle">
                      {section.jobs.length} role{section.jobs.length === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </div>
                <div className="space-y-2.5">
                  {section.jobs.map((j) => {
                    rowIndex += 1;
                    const index = rowIndex;
                    return (
                      <JobCard
                        key={j.slug}
                        job={{ ...j, labels: cardLabels(j.labels) }}
                        onNavigate={() =>
                          trackEvent(
                            jobsIndexJobAnalyticsEvent(),
                            jobsIndexJobAnalyticsData(j.slug, j.tier, index, sorted.length, "row"),
                          )
                        }
                      />
                    );
                  })}
                </div>
              </div>
            ))}
            {sorted.length === 0 &&
              (jobsState === "loading" ? (
                <div role="status" className="min-h-[65vh] space-y-3 text-sm text-ink-muted">
                  <span>Loading open roles…</span>
                  {[1, 2, 3].map((id) => (
                    <div
                      key={id}
                      aria-hidden
                      className="space-y-3 rounded-xl border border-border bg-surface p-5"
                    >
                      <div className="h-4 w-1/3 rounded bg-surface-2" />
                      <div className="h-5 w-3/4 rounded bg-surface-2" />
                      <div className="h-3 w-1/2 rounded bg-surface-2" />
                    </div>
                  ))}
                </div>
              ) : jobsState === "error" ? (
                <div
                  role="status"
                  className="space-y-3 rounded-xl border border-dashed border-border bg-surface px-5 py-12 text-center text-sm text-ink-muted"
                >
                  <p>Open roles couldn’t be loaded.</p>
                  <button
                    type="button"
                    className="text-ink underline"
                    onClick={() => {
                      setJobsState("loading");
                      setJobRequest((request) => request + 1);
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : hasFilters ? (
                <div className="space-y-3 rounded-xl border border-dashed border-border bg-surface px-5 py-12 text-center text-sm text-ink-muted">
                  <p>No roles match these filters.</p>
                  {emptySuggestions.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {emptySuggestions.map((s) => (
                        <button
                          key={s.axis}
                          onClick={() => setFilters(s.patch as Partial<JobsFilterState>)}
                          className="rounded-full border border-border px-3 py-1 text-xs text-ink transition hover:border-ink-subtle"
                        >
                          {s.label} · {s.count} role{s.count === 1 ? "" : "s"}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={onClearFilters}
                    className="text-xs font-medium text-ink underline underline-offset-4"
                  >
                    Clear all filters
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-surface px-5 py-12 text-center text-sm text-ink-muted">
                  No open roles are listed right now.
                </div>
              ))}
          </div>

          <div className="mt-10">
            <NewsletterInline
              variant="quiet"
              title="New roles in the Weekly Brief"
              description="Every Sunday: what's new in the directory and the roles that opened this week."
              source="jobs-index"
            />
          </div>
        </section>

        <aside className="min-w-0">
          <div className="space-y-5 lg:sticky lg:top-28">
            {companies.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="eyebrow mb-2">Hiring now</div>
                <ul className="flex flex-wrap gap-1.5 lg:block lg:space-y-0.5">
                  {visibleCompanies.map((item) => {
                    const active = company === item.company;
                    return (
                      <li key={item.company}>
                        <button
                          type="button"
                          onClick={() => onCompanyFilter(item.company)}
                          aria-pressed={active}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-md px-2 py-1 text-left text-sm transition-colors duration-200 ease-out",
                            active
                              ? "bg-ink text-background"
                              : "text-ink-muted hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <span className="truncate">{item.company}</span>
                          <span className="font-mono text-[11px] opacity-70">{item.count}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {companies.length > visibleCompanies.length || showAllCompanies ? (
                  <button
                    type="button"
                    onClick={() => setShowAllCompanies((value) => !value)}
                    className="mt-2 px-2 text-xs text-ink-muted underline underline-offset-4 hover:text-ink"
                  >
                    {showAllCompanies ? "Show fewer" : `All ${companies.length} companies`}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-surface p-4 text-xs">
              <div className="eyebrow mb-2">How this board works</div>
              <ul className="space-y-1.5 text-ink-muted">
                <li>· Roles come from each employer's own job board or a reviewed submission.</li>
                <li>· Every listing is re-checked daily; filled roles close automatically.</li>
                <li>· You apply on the employer's site. Paid placements are always labeled.</li>
              </ul>
              {postDestination ? (
                <Link
                  to={postDestination.to}
                  onClick={() =>
                    trackEvent(
                      jobsIndexPostAnalyticsEvent(),
                      jobsIndexPostAnalyticsData(jobs.length, "sidebar"),
                    )
                  }
                  className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1 rounded-md bg-ink text-xs font-medium text-background hover:bg-ink/90"
                >
                  Hiring? Post a role <ArrowUpRight className="h-3 w-3" />
                </Link>
              ) : null}
            </div>
          </div>
        </aside>
      </div>
    </PageContainer>
  );
}

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-md border border-border bg-background p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={cn(
            "rounded px-2.5 py-1 text-xs font-medium transition-colors duration-200 ease-out",
            value === o.id ? "bg-ink text-background" : "text-ink-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
