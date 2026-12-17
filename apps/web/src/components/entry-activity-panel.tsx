import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import * as React from "react";

import {
  ENTRY_ACTIVITY_DEFAULT_DAYS,
  ENTRY_ACTIVITY_TYPES,
  ENTRY_ACTIVITY_WINDOWS,
  entryActivityChangePercent,
  type EntryActivity,
  type EntryActivityTrend,
} from "@/lib/entry-activity-lib";
import { cn } from "@/lib/utils";
import type { Category } from "@/types/registry";

type ActivityPayload = EntryActivity & { available?: boolean };

const TYPE_LABELS: Record<(typeof ENTRY_ACTIVITY_TYPES)[number], string> = {
  copy: "Copies",
  open: "Source opens",
  install: "Installs",
  download: "Downloads",
};

export const ENTRY_ACTIVITY_TREND_LABELS: Record<EntryActivityTrend, string> = {
  rising: "Rising",
  steady: "Steady",
  falling: "Falling",
  quiet: "Too little activity to tell",
};

const TREND_ICONS: Record<EntryActivityTrend, React.ElementType> = {
  rising: ArrowUpRight,
  steady: ArrowRight,
  falling: ArrowDownRight,
  quiet: Minus,
};

const CHART_HEIGHT = 56;

function formatDay(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * How often visitors acted on this entry on each recent day, and its direction
 * against the days before. The counts are unauthenticated visitor actions.
 */
export function EntryActivityPanel({ category, slug }: { category: Category; slug: string }) {
  const [days, setDays] = React.useState<number>(ENTRY_ACTIVITY_DEFAULT_DAYS);
  const [state, setState] = React.useState<{
    loading: boolean;
    activity: ActivityPayload | null;
  }>({ loading: true, activity: null });
  const [focused, setFocused] = React.useState<number | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true }));
    setFocused(null);
    fetch(`/api/registry/entries/${category}/${slug}/activity?days=${days}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ActivityPayload | null) => {
        if (cancelled) return;
        setState({
          loading: false,
          activity: payload && Array.isArray(payload.daily) ? payload : null,
        });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, activity: null });
      });
    return () => {
      cancelled = true;
    };
  }, [category, slug, days]);

  const { activity, loading } = state;
  const usable = activity && activity.available !== false;
  const peak = usable ? Math.max(1, ...activity.daily.map((day) => day.total)) : 1;
  const change = usable ? entryActivityChangePercent(activity.total, activity.previousTotal) : null;
  const TrendIcon = usable ? TREND_ICONS[activity.trend] : Minus;
  const shown = usable && focused !== null ? activity.daily[focused] : null;

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">Activity</h3>
        <div className="flex gap-1" role="group" aria-label="Activity window">
          {ENTRY_ACTIVITY_WINDOWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === days}
              onClick={() => setDays(option)}
              className={cn(
                "h-7 rounded-md border px-2 text-xs transition-colors",
                option === days
                  ? "border-ink bg-ink text-background"
                  : "border-border bg-surface text-ink-muted hover:border-ink/20 hover:text-ink",
              )}
            >
              {option} days
            </button>
          ))}
        </div>
      </div>

      {!usable ? (
        <p className="mt-3 text-xs text-ink-muted">
          {loading ? "Loading activity…" : "Activity is unavailable right now."}
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="font-mono text-2xl text-ink">{activity.total.toLocaleString()}</p>
            <p className="text-xs text-ink-muted">
              visitor actions in the last {activity.windowDays} days
            </p>
            <p className="inline-flex items-center gap-1 text-xs text-ink">
              <TrendIcon className="h-3.5 w-3.5" aria-hidden />
              {ENTRY_ACTIVITY_TREND_LABELS[activity.trend]}
              {change !== null && activity.trend !== "quiet" ? (
                <span className="text-ink-muted">
                  ({change > 0 ? "+" : ""}
                  {change}% against the {activity.windowDays} days before)
                </span>
              ) : null}
            </p>
          </div>

          <div
            className="mt-3 flex items-end gap-[2px]"
            style={{ height: CHART_HEIGHT }}
            role="img"
            aria-label={`Visitor actions per day over the last ${activity.windowDays} days`}
            onMouseLeave={() => setFocused(null)}
          >
            {activity.daily.map((day, index) => (
              <button
                key={day.date}
                type="button"
                tabIndex={-1}
                aria-hidden
                onMouseEnter={() => setFocused(index)}
                onFocus={() => setFocused(index)}
                className="flex h-full min-w-0 flex-1 items-end"
              >
                <span
                  className={cn(
                    "block w-full rounded-t-[3px] transition-colors",
                    day.total ? "bg-ink/70" : "bg-border",
                    focused === index && "bg-ink",
                  )}
                  style={{
                    height: day.total
                      ? Math.max(3, Math.round((day.total / peak) * CHART_HEIGHT))
                      : 1,
                  }}
                />
              </button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-ink-muted">
            <span>{formatDay(activity.daily[0].date)}</span>
            <span aria-live="polite">
              {shown
                ? `${formatDay(shown.date)}: ${shown.total.toLocaleString()} (${ENTRY_ACTIVITY_TYPES.filter(
                    (type) => shown[type],
                  )
                    .map((type) => `${shown[type]} ${TYPE_LABELS[type].toLowerCase()}`)
                    .join(", ")})`.replace(" ()", "")
                : `Peak ${peak.toLocaleString()} in a day`}
            </span>
            <span>{formatDay(activity.daily[activity.daily.length - 1].date)}</span>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ENTRY_ACTIVITY_TYPES.map((type) => (
              <div key={type} className="rounded-md border border-border bg-surface px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">{TYPE_LABELS[type]}</dt>
                <dd className="font-mono text-sm text-ink">
                  {activity.totals[type].toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>

          <details className="mt-3 text-xs text-ink-muted">
            <summary className="cursor-pointer hover:text-ink">Daily numbers as a table</summary>
            <div className="mt-2 max-h-56 overflow-auto">
              <table className="w-full text-left font-mono">
                <thead>
                  <tr>
                    <th className="pr-3 font-normal">Day</th>
                    {ENTRY_ACTIVITY_TYPES.map((type) => (
                      <th key={type} className="pr-3 font-normal">
                        {TYPE_LABELS[type]}
                      </th>
                    ))}
                    <th className="font-normal">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.daily.map((day) => (
                    <tr key={day.date}>
                      <td className="pr-3">{day.date}</td>
                      {ENTRY_ACTIVITY_TYPES.map((type) => (
                        <td key={type} className="pr-3 text-ink">
                          {day[type]}
                        </td>
                      ))}
                      <td className="text-ink">{day.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      <p className="mt-3 text-xs text-ink-muted">
        Counts are actions visitors took on this page, one per session per day. Anyone can add to
        them, so they show interest and never change an entry’s ranking or review.
      </p>
    </div>
  );
}
