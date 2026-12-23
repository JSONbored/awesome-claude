import { staticSearchScript } from "@/lib/static-search";
import * as React from "react";
import { createFileRoute, Link, stripSearchParams, useHydrated } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript, itemListScript } from "@/lib/seo-jsonld";
import { X, ArrowRight, ExternalLink, Plus, Search as SearchIcon } from "lucide-react";
import { comparisonGuidance } from "@/data/comparison-guidance";
import { COMPARISONS } from "@/data/comparisons";
import { CategoryPill } from "@/components/badges";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CopyButton } from "@/components/copy-button";
import { COMPARISON_ROWS as ROWS } from "@/components/comparison-table";
import { useCompare } from "@/lib/compare";
import { useFullEntries } from "@/lib/full-entries";
import { serializeCompareItems } from "@/lib/compare-selection";
import { comparePageShareUrlForWindow } from "@/lib/compare-share-link";
import { recordCompareIntentEvent } from "@/lib/compare-entry-actions";
import { COMPARE_PAGE_SURFACE, type CompareAction } from "@/lib/compare-page-actions-ui-lib";
import { comparePageActionsForEntry } from "@/lib/compare-page-actions-interactive-ui-lib";
import { comparePageInteractiveUiState } from "@/lib/compare-page-interactive-ui-lib";
import { compareDecisionBriefState } from "@/lib/compare-decision-brief";
import {
  compareScenarioRankingState,
  type CompareScenarioId,
} from "@/lib/compare-scenario-ranking";
import { compareEvidenceGapsState } from "@/lib/compare-evidence-gaps";
import {
  compareRolloutReadinessState,
  type RolloutPresetId,
} from "@/lib/compare-rollout-readiness";
import {
  compareOperationalFitHeatmapState,
  type OperationalFitPresetId,
} from "@/lib/compare-operational-fit-heatmap";
import {
  compareDeploymentRiskMapState,
  type DeploymentRiskPresetId,
} from "@/lib/compare-deployment-risk-map";
import {
  compareMitigationPriorityState,
  type MitigationPriorityPresetId,
} from "@/lib/compare-mitigation-priority";
import { trackEvent, entryEventKey } from "@/lib/analytics";
import {
  comparePageDecisionPresetAnalyticsData,
  comparePageDecisionPresetAnalyticsEvent,
  comparePageDecisionPresetSurface,
} from "@/lib/compare-page-decision-preset-cta-events";
import {
  comparePageScenarioAnalyticsData,
  comparePageScenarioAnalyticsEvent,
  comparePageScenarioSurface,
} from "@/lib/compare-page-scenario-cta-events";
import {
  comparePageDecisionBriefSurface,
  comparePageEvidenceGapsSurface,
  comparePanelEntryDestination,
} from "@/lib/compare-panel-entry-cta-events";
import {
  comparePageShareLinkCopyAnalyticsData,
  comparePageShareLinkCopyAnalyticsEvent,
} from "@/lib/compare-page-share-link-cta-events";
import {
  comparePageEmptyEgressAnalyticsData,
  comparePageEmptyEgressAnalyticsEvent,
  comparePageEmptyEgressDestination,
} from "@/lib/compare-page-empty-egress-cta-events";
import {
  comparePageAddOpenAnalyticsData,
  comparePageAddOpenAnalyticsEvent,
  comparePageAddSelectAnalyticsData,
  comparePageAddSelectAnalyticsEvent,
  comparePageClearAnalyticsData,
  comparePageClearAnalyticsEvent,
  comparePageOpenDossierAnalyticsData,
  comparePageOpenDossierAnalyticsEvent,
  comparePageRemoveAnalyticsData,
  comparePageRemoveAnalyticsEvent,
} from "@/lib/compare-page-selection-cta-events";
import {
  claimCtaAnalyticsData,
  claimCtaAnalyticsEvent,
  claimCtaDestination,
} from "@/lib/conversion-cta-events";
import { parseEntryRef, sameEntry, type EntryIdentity } from "@/lib/entry-identity";
import { useCatalogSearch } from "@/lib/use-catalog-search";
import { searchParams, text } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";
import { LoadFailure } from "@/components/load-failure";
import { CompareDecisionBriefPanel } from "@/components/compare-decision-brief-panel";
import { CompareScenarioRankingPanel } from "@/components/compare-scenario-ranking-panel";
import { CompareEvidenceGapsPanel } from "@/components/compare-evidence-gaps-panel";
import { CompareRolloutReadinessPanel } from "@/components/compare-rollout-readiness-panel";
import { CompareOperationalFitHeatmapPanel } from "@/components/compare-operational-fit-heatmap-panel";
import { CompareDeploymentRiskMapPanel } from "@/components/compare-deployment-risk-map-panel";
import { CompareMitigationPriorityPanel } from "@/components/compare-mitigation-priority-panel";
import { NewsletterInline } from "@/components/newsletter-inline";

const defaultSearch = { ids: "" };

const compareSearch = searchParams(defaultSearch, { ids: text() });

const loadCompared = createServerFn({ method: "GET" }).handler(async () => {
  const { entryByRef } = await import("@/data/entries");
  return {
    // The head of a page is in the script of every page, so it takes the names from here.
    pages: COMPARISONS.map(({ title, slug }) => ({ name: title, path: `/compare/${slug}` })),
    /** Those of the compared entries that are in the directory. */
    catalog: COMPARISONS.flatMap(({ refs }) =>
      refs.flatMap((ref): EntryIdentity[] => {
        const id = parseEntryRef(ref);
        return id && entryByRef(id.category, id.slug) ? [id] : [];
      }),
    ),
  };
});

export const Route = createFileRoute("/compare/")({
  validateSearch: compareSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadCompared(),
  head: ({ loaderData }) => ({
    meta: [
      { title: "Compare resources — HeyClaude" },
      { name: "description", content: "Side-by-side comparison of Claude workflow resources." },
      { property: "og:title", content: "Compare resources — HeyClaude" },
      {
        property: "og:description",
        content: "Side-by-side comparison of Claude workflow resources.",
      },
      { property: "og:url", content: absoluteUrl("/compare") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/compare") }],
    scripts: [
      staticSearchScript(defaultSearch),
      breadcrumbScript([
        { name: "Directory", path: "/browse" },
        { name: "Compare", path: "/compare" },
      ]),
      itemListScript(loaderData?.pages ?? [], { name: "HeyClaude comparisons" }),
    ],
  }),
  component: ComparePage,
});

function ComparePage() {
  const requested = Route.useSearch();
  const hydrated = useHydrated();
  const sp = hydrated ? requested : defaultSearch;
  const navigate = Route.useNavigate();
  const compare = useCompare();
  const { catalog }: { catalog: EntryIdentity[] } = Route.useLoaderData();

  // Hydrate items from URL on mount/change.
  const [resolvedIds, setResolvedIds] = React.useState("");
  const [failed, setFailed] = React.useState<string[]>([]);
  const cancelRead = React.useRef(() => {});
  const read = (ids: string) => {
    cancelRead.current();
    let gone = false;
    cancelRead.current = () => {
      gone = true;
    };
    void compare.hydrate(ids).then((unread) => {
      if (gone) return;
      setResolvedIds(requested.ids);
      setFailed(unread);
    });
  };
  React.useEffect(() => {
    // Entries that were chosen on another page come along.
    if (!requested.ids && !resolvedIds && compare.items.length) {
      navigate({ search: { ids: serializeCompareItems(compare.items) }, replace: true });
      return;
    }
    read(requested.ids);
    return () => cancelRead.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested.ids]);

  const items = useFullEntries(compare.items);
  const [hoverRow, setHoverRow] = React.useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const { pageUi, emptyUi, actionRowDiverges, actionCells } = React.useMemo(
    () => comparePageInteractiveUiState(items, sp.ids, COMPARISONS, catalog),
    [items, sp.ids, catalog],
  );
  const decisionBrief = React.useMemo(() => compareDecisionBriefState(items), [items]);
  const [scenario, setScenario] = React.useState<CompareScenarioId>("balanced");
  const [rolloutPreset, setRolloutPreset] = React.useState<RolloutPresetId>("team");
  const [fitPreset, setFitPreset] = React.useState<OperationalFitPresetId>("team-default");
  const [riskPreset, setRiskPreset] = React.useState<DeploymentRiskPresetId>("balanced");
  const [mitigationPreset, setMitigationPreset] =
    React.useState<MitigationPriorityPresetId>("balanced");
  const scenarioRanking = React.useMemo(
    () => compareScenarioRankingState(items, scenario),
    [items, scenario],
  );
  const evidenceGaps = React.useMemo(() => compareEvidenceGapsState(items), [items]);
  const rolloutReadiness = React.useMemo(
    () => compareRolloutReadinessState(items, rolloutPreset),
    [items, rolloutPreset],
  );
  const operationalFitHeatmap = React.useMemo(
    () => compareOperationalFitHeatmapState(items, fitPreset),
    [items, fitPreset],
  );
  const deploymentRiskMap = React.useMemo(
    () => compareDeploymentRiskMapState(items, riskPreset),
    [items, riskPreset],
  );
  const mitigationPriority = React.useMemo(
    () => compareMitigationPriorityState(items, mitigationPreset),
    [items, mitigationPreset],
  );

  const onScenarioSelect = React.useCallback(
    (next: CompareScenarioId) => {
      if (next === scenario) return;
      trackEvent(
        comparePageScenarioAnalyticsEvent(),
        comparePageScenarioAnalyticsData(next, items.length),
      );
      setScenario(next);
    },
    [items.length, scenario],
  );
  const onRolloutPresetSelect = React.useCallback(
    (preset: RolloutPresetId) => {
      if (preset === rolloutPreset) return;
      trackEvent(
        comparePageDecisionPresetAnalyticsEvent(),
        comparePageDecisionPresetAnalyticsData("rollout-readiness", preset, items.length),
      );
      setRolloutPreset(preset);
    },
    [items.length, rolloutPreset],
  );
  const onFitPresetSelect = React.useCallback(
    (preset: OperationalFitPresetId) => {
      if (preset === fitPreset) return;
      trackEvent(
        comparePageDecisionPresetAnalyticsEvent(),
        comparePageDecisionPresetAnalyticsData("operational-fit", preset, items.length),
      );
      setFitPreset(preset);
    },
    [fitPreset, items.length],
  );
  const onRiskPresetSelect = React.useCallback(
    (preset: DeploymentRiskPresetId) => {
      if (preset === riskPreset) return;
      trackEvent(
        comparePageDecisionPresetAnalyticsEvent(),
        comparePageDecisionPresetAnalyticsData("deployment-risk", preset, items.length),
      );
      setRiskPreset(preset);
    },
    [items.length, riskPreset],
  );
  const onMitigationPresetSelect = React.useCallback(
    (preset: MitigationPriorityPresetId) => {
      if (preset === mitigationPreset) return;
      trackEvent(
        comparePageDecisionPresetAnalyticsEvent(),
        comparePageDecisionPresetAnalyticsData("mitigation-priority", preset, items.length),
      );
      setMitigationPreset(preset);
    },
    [items.length, mitigationPreset],
  );

  // An entry that could not be read stays in every link, and is read again.
  const withUnread = (entries: EntryIdentity[]) => [
    ...entries,
    ...failed.flatMap((ref) => parseEntryRef(ref) ?? []),
  ];
  const idsOf = (entries: EntryIdentity[]) => serializeCompareItems(withUnread(entries));
  const pushIds = (next: Entry[]) => {
    navigate({ search: { ids: idsOf(next) } });
  };

  const removeItem = (e: Entry) => {
    const next = items.filter((x) => !sameEntry(x, e));
    trackEvent(
      comparePageRemoveAnalyticsEvent(),
      comparePageRemoveAnalyticsData(e.category, e.slug, next.length),
    );
    compare.toggle(e);
    pushIds(next);
  };

  const addItem = (e: Entry) => {
    if (items.length >= 4) return;
    if (items.some((x) => sameEntry(x, e))) return;
    const nextCount = items.length + 1;
    trackEvent(
      comparePageAddSelectAnalyticsEvent(),
      comparePageAddSelectAnalyticsData(e.category, e.slug, nextCount),
    );
    compare.toggle(e);
    pushIds([...items, e]);
    setPickerOpen(false);
  };

  const onClearAll = () => {
    const clearedCount = items.length;
    if (clearedCount === 0) return;
    trackEvent(comparePageClearAnalyticsEvent(), comparePageClearAnalyticsData(clearedCount));
    compare.clear();
    navigate({ search: { ids: "" } });
  };

  const onAddOpen = () => {
    trackEvent(comparePageAddOpenAnalyticsEvent(), comparePageAddOpenAnalyticsData(items.length));
    setPickerOpen(true);
  };

  const onOpenDossier = (entry: Entry) => {
    trackEvent(
      comparePageOpenDossierAnalyticsEvent(),
      comparePageOpenDossierAnalyticsData(entry.category, entry.slug),
    );
  };

  const copyShare = () => comparePageShareUrlForWindow(withUnread(items));

  const [comparisonFilter, setComparisonFilter] = React.useState("");
  // A visitor can type while the catalog bundle is still downloading.
  const filterInput = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (filterInput.current?.value) setComparisonFilter(filterInput.current.value);
  }, []);
  // The entries that the address names are still being read. Those of the tray are not they.
  if (sp.ids && sp.ids !== resolvedIds && sp.ids !== idsOf(items)) return <Skeleton />;
  const unread = <LoadFailure names={failed} onRetry={() => read(idsOf(items))} />;
  if (items.length === 0) {
    const terms = comparisonFilter.trim().toLowerCase().split(/\s+/);
    const matches = emptyUi.popularComparisonLinks
      .flatMap((comparison) => {
        const details = COMPARISONS.find((c) => c.slug === comparison.slug);
        const guide = comparisonGuidance[comparison.slug];
        const text = [
          comparison.heading,
          details?.title,
          details?.refs.join(" "),
          guide?.task,
          guide?.question,
        ]
          .join(" ")
          .toLowerCase();
        return terms.every((term) => text.includes(term))
          ? [{ comparison, guide, refCount: details?.refs.length ?? 0 }]
          : [];
      })
      .sort((a, b) => Number(!!b.guide) - Number(!!a.guide));
    return (
      <div
        className="mx-auto max-w-5xl px-4 py-10 sm:px-6"
        data-static-search={hydrated ? undefined : ""}
      >
        <p role="status" data-search-loading="" className="hidden text-sm text-ink-muted">
          Loading comparison…
        </p>
        <div className="min-w-0">
          <div className="eyebrow">Comparison</div>
          <h1 className="mt-2 h-display-2 text-ink text-balance">Compare tools by task</h1>
          <p className="mt-2 text-sm text-ink-muted">
            Start with a decision below or build a comparison from the directory.
          </p>
          {failed.length ? (
            unread
          ) : emptyUi.invalidUrlHint ? (
            <p className="mt-2 text-sm text-amber-800">{emptyUi.invalidUrlHint}</p>
          ) : null}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 focus-within:border-ink sm:max-w-md">
              <SearchIcon className="size-4 text-ink-muted" aria-hidden />
              <input
                aria-label="Filter comparisons"
                type="search"
                placeholder="Search by task or tool"
                className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none"
                ref={filterInput}
                defaultValue={comparisonFilter}
                onChange={(event) => setComparisonFilter(event.target.value)}
              />
            </label>
            {(() => {
              const destination = comparePageEmptyEgressDestination("browse-directory");
              if (!destination) return null;
              return (
                <Link
                  to={destination.to}
                  className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
                  onClick={() =>
                    trackEvent(
                      comparePageEmptyEgressAnalyticsEvent(),
                      comparePageEmptyEgressAnalyticsData("browse-directory"),
                    )
                  }
                >
                  Browse the directory
                </Link>
              );
            })()}
          </div>
          <div className="mt-6">
            <p role="status" className="mb-3 text-sm text-ink-muted">
              {matches.length} {matches.length === 1 ? "comparison" : "comparisons"}
              {!matches.length && (
                <button
                  className="ml-3 text-ink underline"
                  onClick={() => {
                    setComparisonFilter("");
                    if (filterInput.current) {
                      filterInput.current.value = "";
                      filterInput.current.focus();
                    }
                  }}
                >
                  Clear search
                </button>
              )}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {matches.map(({ comparison, guide, refCount }) => {
                const curatedDestination = comparePageEmptyEgressDestination(
                  "curated-page",
                  comparison.slug,
                );
                const interactiveDestination =
                  comparison.interactiveSearch &&
                  comparePageEmptyEgressDestination(
                    "interactive",
                    comparison.interactiveSearch.ids,
                  );
                if (!curatedDestination || !("params" in curatedDestination)) return null;
                return (
                  <div
                    key={comparison.slug}
                    className="flex flex-col items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 hover:border-border-strong"
                  >
                    <Link
                      to={curatedDestination.to}
                      params={curatedDestination.params}
                      className="flex-1 text-base font-medium text-ink hover:underline"
                      onClick={() =>
                        trackEvent(
                          comparePageEmptyEgressAnalyticsEvent(),
                          comparePageEmptyEgressAnalyticsData(
                            "curated-page",
                            refCount,
                            Boolean(comparison.interactiveSearch),
                          ),
                        )
                      }
                    >
                      {guide?.task ?? comparison.heading}
                      {guide && (
                        <span className="mt-1 block text-sm font-normal text-ink-muted">
                          {guide.question}
                        </span>
                      )}
                    </Link>
                    {interactiveDestination && "search" in interactiveDestination ? (
                      <Link
                        to={interactiveDestination.to}
                        search={interactiveDestination.search}
                        className="py-1 text-xs text-ink-muted hover:text-ink hover:underline"
                        onClick={() =>
                          trackEvent(
                            comparePageEmptyEgressAnalyticsEvent(),
                            comparePageEmptyEgressAnalyticsData("interactive", refCount, true),
                          )
                        }
                      >
                        {comparison.interactiveLabel}
                      </Link>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-page px-4 py-6 sm:px-6">
      <Breadcrumbs home items={[{ label: "Compare" }]} />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="eyebrow">Compare</div>
          <h1 className="mt-1 h-display-2 text-ink text-balance">
            {items.length} {items.length === 1 ? "resource" : "resources"} side by side
          </h1>
          {unread}
          {pageUi.bannerTexts.length > 0 ? (
            <div className="mt-2 space-y-1.5">
              {pageUi.bannerTexts.map((text) => (
                <p key={text} className="text-sm text-ink-muted">
                  {text}
                </p>
              ))}
            </div>
          ) : null}
          {pageUi.singleItemHint ? (
            <p className="mt-2 text-sm text-ink-muted">{pageUi.singleItemHint}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <CopyButton
            value={copyShare()}
            label="Copy share link"
            event={comparePageShareLinkCopyAnalyticsEvent()}
            eventData={comparePageShareLinkCopyAnalyticsData(items.length)}
          />
          <Link
            to="/stack"
            search={{ ids: idsOf(items) }}
            className="inline-flex h-8 items-center rounded-md border border-border bg-surface px-3 text-xs text-ink-muted hover:border-ink/20 hover:text-ink"
          >
            Open as stack
          </Link>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex h-8 items-center rounded-md border border-border bg-surface px-3 text-xs text-ink-muted hover:bg-surface-2 hover:text-ink"
          >
            Clear all
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-auto rounded-xl border border-border">
        <CompareDecisionBriefPanel
          state={decisionBrief}
          surface={comparePageDecisionBriefSurface()}
          className="m-3 mb-0"
        />
        <CompareScenarioRankingPanel
          state={scenarioRanking}
          surface={comparePageScenarioSurface()}
          selectedScenario={scenario}
          onSelectScenario={onScenarioSelect}
          className="m-3"
        />
        <CompareEvidenceGapsPanel
          state={evidenceGaps}
          surface={comparePageEvidenceGapsSurface()}
          className="m-3 mt-0"
        />
        <CompareRolloutReadinessPanel
          state={rolloutReadiness}
          surface={comparePageDecisionPresetSurface("rollout-readiness")}
          selectedPreset={rolloutPreset}
          onSelectPreset={onRolloutPresetSelect}
          className="m-3 mt-0"
        />
        <CompareOperationalFitHeatmapPanel
          state={operationalFitHeatmap}
          surface={comparePageDecisionPresetSurface("operational-fit")}
          selectedPreset={fitPreset}
          onSelectPreset={onFitPresetSelect}
          className="m-3 mt-0"
        />
        <CompareDeploymentRiskMapPanel
          state={deploymentRiskMap}
          surface={comparePageDecisionPresetSurface("deployment-risk")}
          selectedPreset={riskPreset}
          onSelectPreset={onRiskPresetSelect}
          className="m-3 mt-0"
        />
        <CompareMitigationPriorityPanel
          state={mitigationPriority}
          surface={comparePageDecisionPresetSurface("mitigation-priority")}
          selectedPreset={mitigationPreset}
          onSelectPreset={onMitigationPresetSelect}
          className="m-3 mt-0"
        />
      </div>

      <div className="mt-4 overflow-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-20 w-[150px] border-b border-r border-border bg-surface p-3 text-left text-xs uppercase tracking-wider text-ink-subtle"
              >
                Field
              </th>
              {items.map((e) => (
                <th
                  scope="col"
                  key={`${e.category}/${e.slug}`}
                  className="min-w-[260px] max-w-[320px] border-b border-r border-border bg-surface p-3 text-left align-top"
                >
                  <div className="flex items-start justify-between gap-2">
                    {(() => {
                      const destination = comparePanelEntryDestination(e.category, e.slug);
                      if (!destination)
                        return (
                          <span className="font-display text-sm font-semibold text-ink">
                            {e.title}
                          </span>
                        );
                      return (
                        <Link
                          to={destination.to}
                          params={destination.params}
                          onClick={() => onOpenDossier(e)}
                          className="font-display text-sm font-semibold text-ink hover:underline"
                        >
                          {e.title}
                        </Link>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => removeItem(e)}
                      aria-label={`Remove ${e.title}`}
                      className="rounded p-0.5 text-ink-subtle hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{e.description}</p>
                  {(() => {
                    const destination = comparePanelEntryDestination(e.category, e.slug);
                    if (!destination) return null;
                    return (
                      <Link
                        to={destination.to}
                        params={destination.params}
                        onClick={() => onOpenDossier(e)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                      >
                        Open dossier <ArrowRight className="h-3 w-3" />
                      </Link>
                    );
                  })()}
                </th>
              ))}
              {items.length < 4 && (
                <th
                  scope="col"
                  className="min-w-[220px] border-b border-border bg-surface p-3 text-left align-top"
                >
                  <AddColumn
                    open={pickerOpen}
                    setOpen={setPickerOpen}
                    onOpen={onAddOpen}
                    onPick={addItem}
                    exclude={items}
                  />
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            <tr
              className={cn(
                "transition-colors duration-200 ease-out",
                actionRowDiverges ? "bg-amber-500/5" : "bg-surface-2/30",
              )}
            >
              <th
                scope="row"
                className={cn(
                  "sticky left-0 z-10 w-[150px] border-b border-r border-border bg-inherit p-3 text-left align-top text-xs font-medium text-ink-muted",
                  actionRowDiverges && "text-amber-800",
                )}
              >
                Next steps
                {actionRowDiverges ? (
                  <span className="mt-0.5 block text-[10px] font-normal uppercase tracking-wide text-amber-700">
                    Differs
                  </span>
                ) : null}
              </th>
              {items.map((e) => (
                <td
                  key={`actions-${e.category}/${e.slug}`}
                  className={cn(
                    "min-w-[260px] max-w-[320px] border-b border-r border-border p-3 align-top",
                    actionRowDiverges && "bg-amber-500/5",
                  )}
                >
                  <CompareNextActions entry={e} actionCells={actionCells} />
                </td>
              ))}
              {items.length < 4 && (
                <td className="min-w-[220px] border-b border-border p-3 align-top text-xs text-ink-subtle">
                  —
                </td>
              )}
            </tr>
            {ROWS.map((row, i) => {
              const rowDiverges = row.diverges?.(items) ?? false;
              return (
                <tr
                  key={row.label}
                  onMouseEnter={() => setHoverRow(i)}
                  onMouseLeave={() => setHoverRow(null)}
                  className={cn(
                    "transition-colors duration-200 ease-out",
                    rowDiverges
                      ? "bg-amber-500/5"
                      : hoverRow === i
                        ? "bg-accent/5"
                        : i % 2 === 0
                          ? "bg-surface-2/30"
                          : "",
                  )}
                >
                  <th
                    scope="row"
                    className={cn(
                      "sticky left-0 z-10 w-[150px] border-b border-r border-border bg-inherit p-3 text-left align-top text-xs font-medium text-ink-muted",
                      rowDiverges && "text-amber-800",
                    )}
                  >
                    {row.label}
                    {rowDiverges ? (
                      <span className="mt-0.5 block text-[10px] font-normal uppercase tracking-wide text-amber-700">
                        Differs
                      </span>
                    ) : null}
                  </th>
                  {items.map((e) => (
                    <td
                      key={`${e.category}/${e.slug}`}
                      className={cn(
                        "min-w-[260px] max-w-[320px] border-b border-r border-border p-3 align-top",
                        rowDiverges && "bg-amber-500/5",
                      )}
                    >
                      {row.render(e)}
                    </td>
                  ))}
                  {items.length < 4 && (
                    <td className="min-w-[220px] border-b border-border p-3 align-top text-xs text-ink-subtle">
                      —
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-ink-subtle">
        Share this comparison by copying the link above — the selection is encoded in the URL.
      </p>

      <NewsletterInline
        variant="quiet"
        title="More comparisons, weekly"
        description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
        source={sp.ids ? `compare:ids:${sp.ids}` : "compare:interactive"}
        className="mt-14"
      />
    </div>
  );
}

function CompareNextActions({
  entry,
  actionCells,
}: {
  entry: Entry;
  actionCells: ReturnType<typeof comparePageInteractiveUiState>["actionCells"];
}) {
  const actions = comparePageActionsForEntry(entry, actionCells);

  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.map((action) => (
        <CompareActionButton key={action.id} entry={entry} action={action} />
      ))}
    </div>
  );
}

function CompareActionButton({ entry, action }: { entry: Entry; action: CompareAction }) {
  const eventKey = entryEventKey(entry.category, entry.slug);

  if (action.kind === "copy" && action.copyValue) {
    return (
      <CopyButton
        value={action.copyValue}
        label={action.label}
        event={action.analyticsEvent}
        eventData={{ entry: eventKey, surface: COMPARE_PAGE_SURFACE }}
        onCopied={() => {
          if (action.intentType) void recordCompareIntentEvent(action.intentType, entry);
        }}
      />
    );
  }

  if (action.kind === "link") {
    if (action.id === "dossier") {
      const destination = comparePanelEntryDestination(entry.category, entry.slug);
      if (!destination) return null;
      return (
        <Link
          to={destination.to}
          params={destination.params}
          onClick={() => {
            if (action.analyticsEvent) {
              trackEvent(action.analyticsEvent, { entry: eventKey, surface: COMPARE_PAGE_SURFACE });
            }
            if (action.intentType) void recordCompareIntentEvent(action.intentType, entry);
          }}
          className="inline-flex h-7 items-center rounded-md border border-border bg-surface px-2 text-xs font-medium text-ink hover:bg-surface-2"
        >
          {action.label}
        </Link>
      );
    }

    if (action.id === "claim") {
      const destination = claimCtaDestination("claim");
      if (!destination) return null;
      return (
        <Link
          to={destination.to}
          onClick={() => {
            trackEvent(
              claimCtaAnalyticsEvent(),
              claimCtaAnalyticsData("compare-page", entry.category, entry.slug),
            );
          }}
          className="inline-flex h-7 items-center rounded-md border border-border bg-surface px-2 text-xs font-medium text-ink hover:bg-surface-2"
        >
          {action.label}
        </Link>
      );
    }

    if (action.href) {
      return (
        <a
          href={action.href}
          target={action.external ? "_blank" : undefined}
          rel={action.external ? "noreferrer" : undefined}
          onClick={() => {
            if (action.analyticsEvent) {
              trackEvent(action.analyticsEvent, { entry: eventKey, surface: COMPARE_PAGE_SURFACE });
            }
            if (action.intentType) void recordCompareIntentEvent(action.intentType, entry);
          }}
          className="inline-flex h-7 items-center rounded-md border border-border bg-surface px-2 text-xs font-medium text-ink hover:bg-surface-2"
        >
          {action.label}
        </a>
      );
    }
  }

  return null;
}

function Skeleton() {
  return (
    <div
      role="status"
      className="mx-auto min-h-screen max-w-5xl px-4 py-10 text-sm text-ink-muted sm:px-6"
    >
      Loading comparison…
    </div>
  );
}

function AddColumn({
  open,
  setOpen,
  onOpen,
  onPick,
  exclude,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  onOpen: () => void;
  onPick: (e: Entry) => void;
  exclude: Entry[];
}) {
  const [q, setQ] = React.useState("");
  const search = useCatalogSearch(open);
  const results = React.useMemo(() => {
    const list = search ? search({ q, sort: "popular" }).slice(0, 8) : [];
    return list.filter((e) => !exclude.some((x) => sameEntry(x, e)));
  }, [q, exclude, search]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-dashed border-border bg-background px-3 text-xs text-ink-muted hover:bg-surface-2 hover:text-ink"
      >
        <Plus className="h-3.5 w-3.5" />
        Add resource
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 rounded-md border border-border bg-background px-2">
        <SearchIcon className="h-3.5 w-3.5 text-ink-subtle" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search to add…"
          className="h-7 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close picker"
          className="text-ink-subtle hover:text-ink"
        >
          <X className="h-3 w-3" />
        </button>
      </label>
      <ul className="max-h-56 overflow-auto rounded-md border border-border bg-background">
        {results.length === 0 && (
          <li className="px-2 py-1.5 text-xs text-ink-subtle">
            {search ? "No matches." : "Loading…"}
          </li>
        )}
        {results.map((e) => (
          <li key={`${e.category}/${e.slug}`}>
            <button
              type="button"
              onClick={() => onPick(e)}
              className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-surface-2"
            >
              <CategoryPill>{e.category}</CategoryPill>
              <span className="line-clamp-1 text-ink">{e.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
