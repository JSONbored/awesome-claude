import * as React from "react";
import { trendingChipLabel, trendingReasonLabel } from "@/lib/trending-momentum-lib";
import { Link } from "@tanstack/react-router";
import { Star, ArrowUpRight, TrendingUp } from "lucide-react";
import {
  CategoryPill,
  TrustBadge,
  SourceBadge,
  InstallRiskBadge,
  NotesPresenceChips,
} from "@/components/badges";
import { formatCompact } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";
import {
  badgeChromeCategoryAnalyticsData,
  badgeChromeCategoryAnalyticsEvent,
  badgeChromeSourceAnalyticsData,
  badgeChromeSourceAnalyticsEvent,
  badgeChromeTrustAnalyticsData,
  badgeChromeTrustAnalyticsEvent,
} from "@/lib/badge-chrome-cta-events";
import {
  hubTrendingPodiumEntryAnalyticsData,
  hubTrendingPodiumEntryAnalyticsEvent,
  hubEntryDestination,
} from "@/lib/hub-entry-cta-events";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

type TrendingEntry = Entry & {
  trendingScore?: number;
  trendingReasons?: string[];
};

const RANK_STYLES = [
  { ring: "ring-2 ring-trust-trusted/50", chip: "bg-trust-trusted text-background", label: "01" },
  { ring: "ring-1 ring-accent/40", chip: "bg-accent text-ink", label: "02" },
  { ring: "ring-1 ring-trust-limited/40", chip: "bg-trust-limited text-background", label: "03" },
];

export function TrendingPodium({ entries }: { entries: TrendingEntry[] }) {
  const top = entries.slice(0, 3);

  const trackPodiumClick = React.useCallback(
    (entry: TrendingEntry, rank: number) => {
      trackEvent(
        hubTrendingPodiumEntryAnalyticsEvent(),
        hubTrendingPodiumEntryAnalyticsData(entry.category, entry.slug, rank, top.length),
      );
    },
    [top.length],
  );

  if (top.length === 0) return null;

  return (
    <div className="mt-8 grid gap-3 stagger-children sm:grid-cols-3">
      {top.map((e, i) => {
        const style = RANK_STYLES[i] ?? RANK_STYLES[2];
        const isFirst = i === 0;
        const entryDestination = hubEntryDestination(e.category, e.slug);
        return (
          <div
            key={`${e.category}/${e.slug}`}
            className={cn(
              "group hover-lift surface-raised relative flex flex-col overflow-hidden rounded-xl border border-border bg-surface p-4 transition-colors duration-200 ease-out hover:bg-surface-2",
              style.ring,
            )}
          >
            {isFirst && (
              <span
                aria-hidden
                className="pointer-events-none absolute -inset-x-8 -top-24 h-40 rounded-full bg-accent/15 blur-3xl"
              />
            )}
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "inline-flex h-6 items-center rounded-md px-2 font-mono text-[11px] font-semibold",
                  style.chip,
                )}
              >
                #{style.label}
              </span>
              <div className="inline-flex items-center gap-1 font-mono text-xs text-trust-trusted tabular-nums">
                <TrendingUp className="h-3 w-3" />
                {typeof e.trendingScore === "number"
                  ? trendingChipLabel(e.trendingReasons)
                  : "Popular"}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <CategoryPill
                asLink
                category={e.category}
                onNavigate={() =>
                  trackEvent(
                    badgeChromeCategoryAnalyticsEvent(),
                    badgeChromeCategoryAnalyticsData(e.category, "trending-podium"),
                  )
                }
              >
                {e.category}
              </CategoryPill>
              <TrustBadge
                level={e.trust}
                asLink
                onNavigate={() =>
                  trackEvent(
                    badgeChromeTrustAnalyticsEvent(),
                    badgeChromeTrustAnalyticsData(e.trust, "trending-podium"),
                  )
                }
              />
              <SourceBadge
                status={e.source}
                asLink
                onNavigate={() =>
                  trackEvent(
                    badgeChromeSourceAnalyticsEvent(),
                    badgeChromeSourceAnalyticsData(e.source, "trending-podium"),
                  )
                }
              />
              <InstallRiskBadge
                hideWhenRedundant
                entry={e}
                size="xs"
                asLink
                surface="trending-podium"
              />
              <NotesPresenceChips entry={e} asLink surface="trending-podium" />
            </div>
            {entryDestination ? (
              <Link
                to={entryDestination.to}
                params={entryDestination.params}
                onClick={() => trackPodiumClick(e, i + 1)}
                className="mt-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded-sm"
              >
                <div className="font-display text-lg font-semibold leading-snug text-ink group-hover:underline">
                  {e.title}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{e.description}</p>
              </Link>
            ) : (
              <div className="mt-2 min-w-0">
                <div className="font-display text-lg font-semibold leading-snug text-ink">
                  {e.title}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{e.description}</p>
              </div>
            )}

            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0 text-[11px] text-ink-subtle">
                {(e.trendingReasons ?? ["source_backed_fallback"])
                  .slice(0, 2)
                  .map(trendingReasonLabel)
                  .join(" · ")}
              </div>
              <div className="flex flex-col items-end gap-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                {e.repoStats?.stars !== undefined && (
                  <div className="inline-flex items-center gap-1" title="Source repository stars">
                    <Star className="h-3 w-3" /> {formatCompact(e.repoStats.stars)}
                  </div>
                )}
                {/* The source badge above already says "Source-backed"; only flag the exception. */}
                {e.source === "unverified" && <div className="text-ink-subtle">unverified</div>}
              </div>
            </div>

            {entryDestination ? (
              <Link
                to={entryDestination.to}
                params={entryDestination.params}
                onClick={() => trackPodiumClick(e, i + 1)}
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Inspect <ArrowUpRight className="h-3 w-3" />
              </Link>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
