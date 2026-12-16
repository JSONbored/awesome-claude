import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Search,
  ArrowRight,
  Compass,
  Flame,
  ShieldCheck,
  GitBranch,
  Sparkles,
  Sun,
  Moon,
  Keyboard,
  Send,
  Star,
  TerminalSquare,
  Shield,
  Lock,
} from "lucide-react";
import { CategoryPill, Kbd, TrustBadge } from "./badges";
import { useTheme } from "@/lib/theme";
import { useShortcuts } from "./shortcuts-dialog";
import { cn } from "@/lib/utils";
import { CATEGORIES } from "@/types/registry";
import { commandPreview, filterCommandActions } from "@/lib/command-bar-actions-lib";
import { trackEvent } from "@/lib/analytics";
import {
  commandBarActionDestination,
  commandBarActionSelectAnalyticsData,
  commandBarActionSelectAnalyticsEvent,
  commandBarEntryDestination,
  commandBarResultSelectAnalyticsData,
  commandBarResultSelectAnalyticsEvent,
  commandBarScopeSelectAnalyticsData,
  commandBarScopeSelectAnalyticsEvent,
  commandBarSearchDestination,
  commandBarSearchSubmitAnalyticsData,
  commandBarSearchSubmitAnalyticsEvent,
} from "@/lib/command-bar-cta-events";

export const COMMAND_BAR_INPUT_ID = "hc-command-bar-input";

type ActionItem = {
  id: string;
  label: string;
  hint?: string;
  Icon: React.ComponentType<{ className?: string }>;
  run: () => void;
};

export function CommandBar({
  size = "md",
  autoFocus = false,
  showHint = true,
  className,
}: {
  size?: "md" | "lg";
  autoFocus?: boolean;
  showHint?: boolean;
  className?: string;
}) {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const [quickCat, setQuickCat] = React.useState<string>("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const listboxId = React.useId();
  const navigate = useNavigate();
  const { toggle: toggleTheme } = useTheme();
  const shortcuts = useShortcuts();

  // Lazy-load the in-memory search index (and the registry dataset it pulls in) only when the
  // bar is opened or typed into, so the ~1 MB dataset stays out of the universal client bundle.
  const [searchFn, setSearchFn] = React.useState<
    (typeof import("@/data/browse-search"))["search"] | null
  >(null);
  React.useEffect(() => {
    if ((!open && !q) || searchFn) return;
    let cancelled = false;
    void import("@/data/browse-search").then((m) => {
      if (!cancelled) setSearchFn(() => m.search);
    });
    return () => {
      cancelled = true;
    };
  }, [open, q, searchFn]);

  const matches = React.useMemo(
    () => (q.trim() && searchFn ? searchFn({ q, sort: "popular" }) : []),
    [q, searchFn],
  );
  const { counts, results, total } = React.useMemo(
    () => commandPreview(matches, quickCat),
    [matches, quickCat],
  );
  const showCounts = Boolean(q.trim() && searchFn);

  const actions = React.useMemo<ActionItem[]>(() => {
    const nav = (actionId: string) => {
      const destination = commandBarActionDestination(actionId);
      if (!destination) return;
      navigate({ to: destination.to });
    };
    const all: ActionItem[] = [
      {
        id: "go-browse",
        label: "Browse all resources",
        hint: "/browse",
        Icon: Compass,
        run: () => nav("go-browse"),
      },
      {
        id: "go-trending",
        label: "Trending this week",
        hint: "/trending",
        Icon: Flame,
        run: () => nav("go-trending"),
      },
      {
        id: "go-ecosystem",
        label: "Ecosystem & integrations",
        hint: "/ecosystem",
        Icon: GitBranch,
        run: () => nav("go-ecosystem"),
      },
      {
        id: "go-quality",
        label: "Registry quality",
        hint: "/quality",
        Icon: ShieldCheck,
        run: () => nav("go-quality"),
      },
      {
        id: "go-best",
        label: "Best of HeyClaude",
        hint: "/best",
        Icon: Sparkles,
        run: () => nav("go-best"),
      },
      {
        id: "go-submit",
        label: "Submit a resource",
        hint: "/submit",
        Icon: Send,
        run: () => nav("go-submit"),
      },
      {
        id: "go-feeds",
        label: "RSS feeds & email subscriptions",
        hint: "/feeds",
        Icon: GitBranch,
        run: () => nav("go-feeds"),
      },
      {
        id: "go-subscriptions",
        label: "Manage subscriptions",
        hint: "/subscriptions",
        Icon: Sparkles,
        run: () => nav("go-subscriptions"),
      },
      {
        id: "go-saved",
        label: "Saved searches",
        hint: "/browse",
        Icon: Sparkles,
        run: () => nav("go-saved"),
      },
      { id: "toggle-theme", label: "Toggle theme", Icon: Sun, run: () => toggleTheme() },
      {
        id: "shortcuts",
        label: "Show keyboard shortcuts",
        hint: "?",
        Icon: Keyboard,
        run: () => shortcuts?.open(),
      },
    ];
    return filterCommandActions(all, q);
  }, [q, navigate, toggleTheme, shortcuts]);

  // Build a flat option list (results first, then actions) for keyboard nav.
  type Opt = { kind: "result"; r: (typeof results)[number] } | { kind: "action"; a: ActionItem };
  const options: Opt[] = React.useMemo(
    () => [
      ...results.map((r) => ({ kind: "result" as const, r })),
      ...actions.map((a) => ({ kind: "action" as const, a })),
    ],
    [results, actions],
  );

  React.useEffect(() => {
    setActive(0);
  }, [q, quickCat]);

  const submit = () => {
    const destination = commandBarSearchDestination(q, quickCat);
    if (!destination) return;
    trackEvent(
      commandBarSearchSubmitAnalyticsEvent(),
      commandBarSearchSubmitAnalyticsData(queryLength, results.length, quickCat),
    );
    setOpen(false);
    inputRef.current?.blur();
    navigate({ to: destination.to, search: destination.search });
  };

  const queryLength = q.trim().length;

  const trackResultSelect = React.useCallback(
    (category: string, slug: string, resultIndex: number) => {
      trackEvent(
        commandBarResultSelectAnalyticsEvent(),
        commandBarResultSelectAnalyticsData(
          category,
          slug,
          resultIndex,
          results.length,
          quickCat,
          queryLength,
        ),
      );
    },
    [queryLength, quickCat, results.length],
  );

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && wrapperRef.current?.contains(next)) return;
    setOpen(false);
  };

  const activate = (i: number) => {
    const opt = options[i];
    if (!opt) return submit();
    if (opt.kind === "result") {
      const destination = commandBarEntryDestination(opt.r.category, opt.r.slug);
      if (!destination) return submit();
      trackResultSelect(opt.r.category, opt.r.slug, i);
      navigate({ to: destination.to, params: destination.params });
    } else {
      trackEvent(
        commandBarActionSelectAnalyticsEvent(),
        commandBarActionSelectAnalyticsData(opt.a.id, queryLength, results.length),
      );
      opt.a.run();
    }
    setOpen(false);
    inputRef.current?.blur();
  };

  const activeOptionId = options[active] ? `${listboxId}-opt-${active}` : undefined;

  const showPanel = open && (options.length > 0 || Boolean(q.trim()));

  return (
    <div
      ref={wrapperRef}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === "Escape" && e.target !== inputRef.current) {
          e.preventDefault();
          inputRef.current?.focus();
          setOpen(false);
        }
      }}
      className={cn("relative w-full", className)}
    >
      <label htmlFor={COMMAND_BAR_INPUT_ID} className="sr-only">
        Search the HeyClaude registry
      </label>
      <div
        role="combobox"
        aria-expanded={showPanel}
        aria-haspopup="listbox"
        aria-owns={listboxId}
        aria-controls={listboxId}
        className={cn(
          "flex items-center gap-3 rounded-xl border border-border-strong bg-surface px-4 transition-shadow focus-within:ring-2 focus-within:ring-accent/40",
          size === "lg" ? "h-16" : "h-12",
        )}
      >
        <Search
          aria-hidden
          className={cn("text-ink-muted", size === "lg" ? "h-5 w-5" : "h-4 w-4")}
        />
        <input
          id={COMMAND_BAR_INPUT_ID}
          ref={inputRef}
          autoFocus={autoFocus}
          type="search"
          role="searchbox"
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-keyshortcuts="/ Meta+K Control+K Shift+Enter"
          aria-activedescendant={activeOptionId}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (options.length ? (a + 1) % options.length : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (options.length ? (a - 1 + options.length) % options.length : 0));
            } else if (e.key === "Home") {
              e.preventDefault();
              setActive(0);
            } else if (e.key === "End") {
              e.preventDefault();
              setActive(Math.max(options.length - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (options.length && !e.shiftKey) activate(active);
              else submit();
            } else if (e.key === "Escape") {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Search Claude workflows"
          className={cn(
            // min-w-0: an <input> carries a default intrinsic width (~200px), so
            // without this the header row cannot shrink below it and overflows.
            "min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-subtle focus:outline-none focus-visible:outline-none",
            size === "lg" ? "text-base" : "text-sm",
          )}
        />
        {showHint && (
          <div className="hidden items-center gap-1 text-ink-subtle sm:flex" aria-hidden>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </div>
        )}
      </div>

      <span className="sr-only" aria-live="polite" role="status">
        {q.trim()
          ? `${total} ${total === 1 ? "result" : "results"} and ${actions.length} ${actions.length === 1 ? "action" : "actions"} for ${q}`
          : ""}
      </span>

      {showPanel && (
        // Anchored to the input's right edge and sized independently of it:
        // `min-w-full` keeps the panel flush with a wide input (home hero),
        // while the fixed width lets it grow leftward out of a narrow one
        // (header) instead of inheriting a ~200px column.
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(34rem,calc(100vw-2rem))] min-w-full overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-3 py-2">
            <select
              aria-label="Search category"
              value={quickCat}
              onChange={(e) => {
                const category = e.target.value;
                trackEvent(
                  commandBarScopeSelectAnalyticsEvent(),
                  commandBarScopeSelectAnalyticsData(category, queryLength),
                );
                setQuickCat(category);
              }}
              className="min-w-0 max-w-full rounded-md border border-border bg-surface px-2 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">All categories{showCounts ? ` (${matches.length})` : ""}</option>
              {CATEGORIES.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                  {showCounts ? ` (${counts.get(id) ?? 0})` : ""}
                </option>
              ))}
            </select>
            {showCounts && (
              <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                {total > results.length
                  ? `Top ${results.length} of ${total}`
                  : `${total} ${total === 1 ? "match" : "matches"}`}
              </span>
            )}
          </div>
          {showCounts && !total && (
            <p className="px-4 pt-3 text-sm text-ink-muted">
              {matches.length
                ? "No matches in this category. Choose All categories to see other results."
                : "No matches. Try fewer words or open Browse for suggestions."}
            </p>
          )}

          {/*
            overflow-x-hidden is load-bearing: with only `overflow-y-auto`, CSS
            computes the x axis to `auto` too, so any over-wide row silently
            turns the list into a horizontal scroller.
          */}
          <ul
            id={listboxId}
            role="listbox"
            aria-label="Search results and actions"
            className="max-h-[min(24rem,42dvh)] overflow-y-auto overflow-x-hidden py-1"
          >
            {results.length > 0 && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle"
              >
                Results
              </li>
            )}
            {results.map((r, i) => {
              const destination = commandBarEntryDestination(r.category, r.slug);
              if (!destination) return null;
              const hasSafety = Boolean(r.safetyNotes);
              const hasPrivacy = Boolean(r.privacyNotes);
              const installable = Boolean(r.installCommand);
              const stars = typeof r.repoStats?.stars === "number" ? r.repoStats.stars : null;
              return (
                <li
                  key={`${r.category}/${r.slug}`}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={active === i}
                >
                  <Link
                    to={destination.to}
                    params={destination.params}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => trackResultSelect(r.category, r.slug, i)}
                    className={cn(
                      "flex flex-col gap-1 px-4 py-2 text-sm focus-visible:outline-none",
                      active === i && "bg-surface-2",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CategoryPill className="shrink-0">{r.category}</CategoryPill>
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">
                        {r.title}
                      </span>
                      <TrustBadge level={r.trust} className="shrink-0" />
                    </div>
                    <div className="flex min-w-0 items-center gap-2 pl-1 text-[11px] text-ink-muted">
                      <span className="line-clamp-1 min-w-0 flex-1">{r.description}</span>
                      {installable && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1"
                          title="Installable"
                        >
                          <TerminalSquare className="h-3 w-3" aria-hidden /> install
                        </span>
                      )}
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1",
                          hasSafety ? "text-ink-muted" : "text-ink-subtle",
                        )}
                        title={hasSafety ? "Safety notes present" : "No safety notes"}
                      >
                        <Shield className="h-3 w-3" aria-hidden /> {hasSafety ? "safety" : "—"}
                      </span>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1",
                          hasPrivacy ? "text-ink-muted" : "text-ink-subtle",
                        )}
                        title={hasPrivacy ? "Privacy notes present" : "No privacy notes"}
                      >
                        <Lock className="h-3 w-3" aria-hidden /> {hasPrivacy ? "privacy" : "—"}
                      </span>
                      {stars !== null && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 tabular-nums"
                          title={`${stars.toLocaleString()} source repository stars`}
                        >
                          <Star className="h-3 w-3" aria-hidden />
                          {stars >= 1000 ? `${(stars / 1000).toFixed(1)}k` : stars}
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
            {actions.length > 0 && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle"
              >
                Actions
              </li>
            )}
            {actions.map((a, j) => {
              const i = results.length + j;
              const Icon = a.Icon;
              return (
                <li
                  key={a.id}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={active === i}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      activate(i);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 px-4 py-2 text-left text-sm focus-visible:outline-none",
                      active === i && "bg-surface-2",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
                    <span className="font-medium text-ink">{a.label}</span>
                    {a.hint && (
                      <span className="ml-auto font-mono text-[11px] text-ink-subtle">
                        {a.hint}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {q.trim() && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={submit}
              className="flex w-full items-center justify-between border-t border-border bg-surface-2 px-4 py-2 text-xs text-ink-muted hover:text-ink"
            >
              <span className="flex min-w-0 items-center gap-2">
                {showCounts && !total ? "Open Browse" : "See all results"}
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              <span className="hidden font-mono sm:inline">Shift + Enter</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Global ⌘K / Ctrl+K / "/" focuser. Mount once near the app shell.
 */
export function useGlobalCommandKey() {
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const el = document.getElementById(COMMAND_BAR_INPUT_ID) as HTMLInputElement | null;
        el?.focus();
        el?.select();
      } else if (
        e.key === "/" &&
        !e.shiftKey &&
        !(e.target as HTMLElement | null)?.matches("input, textarea, [contenteditable='true']")
      ) {
        e.preventDefault();
        const el = document.getElementById(COMMAND_BAR_INPUT_ID) as HTMLInputElement | null;
        el?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}
