import { Link } from "@tanstack/react-router";
import * as React from "react";

import { CategoryPill } from "@/components/badges";
import { ENTRY_ACTIVITY_WINDOWS, type EntryActivityTrend } from "@/lib/entry-activity-lib";
import { cn } from "@/lib/utils";

type BoardEntry = {
  category: string;
  slug: string;
  title: string;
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
  { id: "popular", title: "Most used", empty: "No activity recorded in this window yet." },
  { id: "rising", title: "Rising", empty: "Nothing is clearly rising in this window." },
  { id: "falling", title: "Falling", empty: "Nothing is clearly falling in this window." },
] as const;

function changeText(entry: BoardEntry) {
  if (entry.changePercent === null) return entry.previous ? "" : "new activity";
  return `${entry.changePercent > 0 ? "+" : ""}${entry.changePercent}%`;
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
    const params = new URLSearchParams({ days: String(days), limit: "8" });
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
    <section aria-labelledby="activity-board" className="mt-12 border-t border-border pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="activity-board" className="h-display-2 text-ink">
            Visitor activity
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Copies, source opens, installs and downloads on HeyClaude, compared with the same number
            of days before. Anyone can add to these counts, so they sit beside the ranking above and
            never change it.
          </p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Activity window">
          {ENTRY_ACTIVITY_WINDOWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === days}
              onClick={() => setDays(option)}
              className={cn(
                "h-8 rounded-md border px-3 text-xs transition-colors",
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
        <p className="mt-4 text-sm text-ink-muted">
          {loading ? "Loading activity…" : "Activity is unavailable right now."}
        </p>
      ) : (
        <div className="mt-5 grid gap-6 lg:grid-cols-3">
          {LISTS.map((list) => {
            const entries = board[list.id];
            return (
              <div key={list.id}>
                <h3 className="text-sm font-medium text-ink">{list.title}</h3>
                {entries.length ? (
                  <ol className="mt-2 divide-y divide-border rounded-lg border border-border bg-surface">
                    {entries.map((entry) => (
                      <li key={`${entry.category}/${entry.slug}`} className="px-3 py-2">
                        <Link
                          to="/entry/$category/$slug"
                          params={{ category: entry.category, slug: entry.slug }}
                          className="block text-sm text-ink hover:underline"
                        >
                          {entry.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <CategoryPill category={entry.category}>{entry.category}</CategoryPill>
                          <span className="font-mono text-ink">
                            {entry.current.toLocaleString()}
                          </span>
                          <span>
                            was {entry.previous.toLocaleString()}
                            {changeText(entry) ? ` (${changeText(entry)})` : ""}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-xs text-ink-muted">{list.empty}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
