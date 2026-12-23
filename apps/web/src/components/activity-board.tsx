import { Link } from "@tanstack/react-router";
import {
  ArrowDownRight,
  ArrowUpRight,
  Flame,
  Info,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import * as React from "react";

import { EntryBrandMark } from "@/components/entry-brand-mark";
import { ENTRY_ACTIVITY_WINDOWS, type EntryActivityTrend } from "@/lib/entry-activity-lib";
import { cn } from "@/lib/utils";

type BoardEntry = {
  category: string;
  slug: string;
  title: string;
  iconUrl?: string;
  current: number;
  previous: number;
  trend: EntryActivityTrend;
  changePercent: number | null;
};

type BoardPayload = {
  available?: boolean;
  windowDays: number;
  popular: BoardEntry[];
  rising: BoardEntry[];
  falling: BoardEntry[];
};

const LISTS = [
  { id: "popular", title: "Most used", icon: Flame, empty: "No activity in this window yet" },
  { id: "rising", title: "Rising", icon: TrendingUp, empty: "Nothing clearly rising" },
  { id: "falling", title: "Falling", icon: TrendingDown, empty: "Nothing clearly falling" },
] as const;

/** The change against the window before, as an icon and a short label. */
function ChangeChip({ entry }: { entry: BoardEntry }) {
  if (entry.changePercent === null) {
    if (entry.previous || !entry.current) return null;
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5 text-[11px] text-ink-muted">
        <Sparkles className="size-3" aria-hidden />
        new
      </span>
    );
  }
  if (entry.changePercent === 0) return null;
  const up = entry.changePercent > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[11px]",
        up ? "bg-trust-trusted/10 text-trust-trusted" : "bg-trust-limited/10 text-trust-limited",
      )}
      title={`${entry.previous.toLocaleString()} in the window before`}
    >
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">{up ? "up" : "down"}</span>
      {Math.abs(entry.changePercent)}%
    </span>
  );
}

function BoardRows({ entries }: { entries: BoardEntry[] }) {
  const peak = Math.max(1, ...entries.map((entry) => entry.current));
  return (
    <ol className="mt-3 space-y-1">
      {entries.map((entry, index) => (
        <li key={`${entry.category}/${entry.slug}`}>
          <Link
            to="/entry/$category/$slug"
            params={{ category: entry.category, slug: entry.slug }}
            className="group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2"
          >
            <span className="w-4 shrink-0 text-right font-mono text-[11px] text-ink-subtle">
              {index + 1}
            </span>
            <EntryBrandMark
              entry={entry}
              src={entry.iconUrl}
              size="md"
              className="size-9 rounded-lg"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink group-hover:underline">
                {entry.title}
              </span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-border/60">
                <span
                  className="block h-full rounded-full bg-ink/70"
                  style={{ width: `${Math.max(4, Math.round((entry.current / peak) * 100))}%` }}
                />
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="font-mono text-sm text-ink">{entry.current.toLocaleString()}</span>
              <ChangeChip entry={entry} />
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/**
 * The entries visitors used most in a window, and those gaining or losing the
 * most against the window before. Shown beside the trending list, never mixed
 * into its order.
 */
export function ActivityBoard({ category = "" }: { category?: string }) {
  const [days, setDays] = React.useState<number>(7);
  const [state, setState] = React.useState<{ loading: boolean; board: BoardPayload | null }>({
    loading: true,
    board: null,
  });

  React.useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true }));
    const params = new URLSearchParams({ days: String(days), limit: "6" });
    if (category) params.set("category", category);
    fetch(`/api/registry/activity?${params}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: BoardPayload | null) => {
        if (cancelled) return;
        setState({
          loading: false,
          board: payload && Array.isArray(payload.popular) ? payload : null,
        });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, board: null });
      });
    return () => {
      cancelled = true;
    };
  }, [days, category]);

  const { board, loading } = state;
  const usable = board && board.available !== false;

  return (
    <section aria-labelledby="activity-board" className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Visitor activity</p>
          <h2 id="activity-board" className="mt-2 h-display-2 text-ink">
            What people are using
          </h2>
        </div>
        <div
          className="inline-flex rounded-lg border border-border bg-surface p-0.5"
          role="group"
          aria-label="Activity window"
        >
          {ENTRY_ACTIVITY_WINDOWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === days}
              onClick={() => setDays(option)}
              className={cn(
                "h-8 rounded-md px-3 font-mono text-xs transition-colors",
                option === days ? "bg-ink text-background" : "text-ink-muted hover:text-ink",
              )}
            >
              {option}d
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {LISTS.map((list) => {
          const entries = usable ? board[list.id] : [];
          const Icon = list.icon;
          return (
            <div key={list.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-7 items-center justify-center rounded-md bg-surface-2 text-ink">
                  <Icon className="size-4" aria-hidden />
                </span>
                <h3 className="text-sm font-semibold text-ink">{list.title}</h3>
              </div>
              {loading && !usable ? (
                <div className="mt-3 space-y-2" aria-hidden>
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="skeleton-shimmer h-11 rounded-lg" />
                  ))}
                </div>
              ) : entries.length ? (
                <BoardRows entries={entries} />
              ) : (
                <p className="mt-3 rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-ink-muted">
                  {usable ? list.empty : "Activity is unavailable right now"}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-xs text-ink-subtle">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Copies, source opens, installs and downloads on HeyClaude against the window before. Anyone
        can add to these counts, so they never change the ranking above.
      </p>
    </section>
  );
}
