import * as React from "react";
import { createFileRoute, Link, stripSearchParams, useHydrated } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Layers, Plus, Search as SearchIcon, TriangleAlert, X } from "lucide-react";
import { z } from "zod";

import { CategoryPill } from "@/components/badges";
import { CommandBlock } from "@/components/command-block";
import { CopyButton } from "@/components/copy-button";
import { EntryTileMark } from "@/components/entry-tile-mark";
import { LoadFailure } from "@/components/load-failure";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { entryRef, parseEntryRef, sameEntry } from "@/lib/entry-identity";
import { useNamedEntries } from "@/lib/full-entries";
import { absoluteUrl } from "@/lib/seo";
import {
  STACK_CLIENTS,
  STACK_LIMIT,
  isStackClient,
  sanitizeStackName,
  splitStackByClient,
  stackAsksFirst,
  stackInstallCommand,
  stackPath,
  type StackClient,
} from "@/lib/stack-lib";
import { staticSearchScript } from "@/lib/static-search";
import { useCatalogSearch } from "@/lib/use-catalog-search";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

const defaultSearch = { ids: "", name: "", client: "claude-code" };

const searchSchema = z.object({
  ids: z.string().catch(defaultSearch.ids).default(defaultSearch.ids),
  name: z.string().catch(defaultSearch.name).default(defaultSearch.name),
  client: z.string().catch(defaultSearch.client).default(defaultSearch.client),
});

const DESCRIPTION =
  "A stack is a set of HeyClaude entries shared as one link and installed with one command for Claude Code, Codex, Cursor, Windsurf or Gemini CLI.";

const STARTER_CATEGORIES = ["mcp", "rules", "agents", "commands"];

/** Well-known entries to start from: the most starred sources the command can install. */
const loadStarters = createServerFn({ method: "GET" }).handler(async () => {
  const { ENTRIES } = await import("@/data/entries");
  const { outlineCard } = await import("@/data/browse-card");
  return ENTRIES.filter((entry) => STARTER_CATEGORIES.includes(entry.category))
    .filter((entry) => !entry.repoStats?.archived && (entry.repoStats?.stars ?? 0) > 0)
    .sort((left, right) => (right.repoStats?.stars ?? 0) - (left.repoStats?.stars ?? 0))
    .slice(0, 6)
    .map(outlineCard);
});

export const Route = createFileRoute("/stack")({
  validateSearch: searchSchema,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadStarters(),
  head: () => ({
    meta: [
      { title: "Stacks — HeyClaude" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Stacks — HeyClaude" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/stack") },
      // Every stack is a query string on this one page, and its name comes
      // from the link, so stack links stay out of search indexes.
      { name: "robots", content: "noindex, follow" },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/stack") }],
    scripts: [staticSearchScript(defaultSearch)],
  }),
  component: StackPage,
});

function StackPage() {
  const requested = Route.useSearch();
  const hydrated = useHydrated();
  const sp = hydrated ? requested : defaultSearch;
  const navigate = Route.useNavigate();

  const { entries, reading, failed, retry, keep } = useNamedEntries(sp.ids, STACK_LIMIT);
  const unread = failed.flatMap((ref) => parseEntryRef(ref) ?? []);
  const name = sanitizeStackName(sp.name);
  const client: StackClient = isStackClient(sp.client) ? sp.client : "claude-code";
  const { manual } = splitStackByClient(entries, client);
  const command = stackInstallCommand(entries, client);
  const clientLabel = STACK_CLIENTS.find((item) => item.id === client)?.label ?? client;
  const starters: Entry[] = Route.useLoaderData();
  const ready = hydrated && !reading;

  // An entry that could not be read stays in the address.
  const setEntries = (next: Entry[]) =>
    navigate({
      search: { ...requested, ids: [...next.map(entryRef), ...failed].join(",") },
      replace: true,
    });
  const add = (entry: Entry) => {
    keep(entry);
    setEntries([...entries, entry]);
  };

  return (
    <PageContainer>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          eyebrow="Stack"
          title={
            !ready ? (
              <span className="skeleton-shimmer inline-block h-[1em] w-64 rounded-lg align-middle" />
            ) : (
              name || (entries.length ? "Untitled stack" : "Build a stack")
            )
          }
          description={
            !ready || entries.length
              ? undefined
              : "Pick entries, share them as one link, install them with one command."
          }
          actions={
            entries.length ? (
              <CopyButton
                value={absoluteUrl(stackPath([...entries, ...unread], name))}
                label="Copy stack link"
              />
            ) : undefined
          }
        />

        <LoadFailure names={failed} onRetry={retry} />
        {!ready ? (
          <div className="mt-10 space-y-4" aria-hidden>
            <div className="skeleton-shimmer h-20 rounded-xl" />
            <div className="skeleton-shimmer h-64 rounded-2xl" />
          </div>
        ) : entries.length === 0 ? (
          <section
            aria-label="Start a stack"
            className="mt-8 rounded-2xl border border-dashed border-border-strong bg-surface px-6 py-12 text-center"
          >
            <span className="mx-auto inline-flex size-12 items-center justify-center rounded-xl bg-accent text-accent-ink">
              <Layers className="size-6" aria-hidden />
            </span>
            <p className="mx-auto mt-4 max-w-md text-sm text-ink-muted">
              {sp.ids && !failed.length
                ? "The entries in this link are no longer listed. Start a new stack below."
                : "Nothing is saved on our side. The link is the stack."}
            </p>
            <div className="mx-auto mt-6 max-w-md text-left">
              <StackPicker exclude={entries} onPick={add} />
            </div>
            {starters.length > 0 && (
              <div className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
                {starters.map((entry) => (
                  <button
                    key={entryRef(entry)}
                    type="button"
                    onClick={() => add(entry)}
                    className="hover-lift inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs text-ink hover:border-ink/30"
                  >
                    <Plus className="size-3.5 text-ink-subtle" aria-hidden />
                    {entry.title}
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="mt-10 space-y-12">
            <section aria-labelledby="stack-install">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 id="stack-install" className="font-display text-xl font-semibold text-ink">
                  Install
                </h2>
                <div
                  className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1"
                  role="group"
                  aria-label="Coding agent"
                >
                  {STACK_CLIENTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={item.id === client}
                      onClick={() =>
                        navigate({ search: { ...requested, client: item.id }, replace: true })
                      }
                      className={cn(
                        "h-8 rounded-md px-3 text-xs transition-colors",
                        item.id === client
                          ? "bg-background font-medium text-ink shadow-sm"
                          : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              {command ? (
                <>
                  <CommandBlock command={command} className="mt-4" />
                  <p className="mt-3 text-sm text-ink-muted">
                    Paste it in your project. Files that already differ are left alone.
                    {stackAsksFirst(entries, client)
                      ? " It shows each script and asks before installing it."
                      : null}
                  </p>
                </>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-ink-muted">
                  Nothing here installs by command for {clientLabel}. Open each entry for its steps.
                </p>
              )}
            </section>

            <section aria-labelledby="stack-entries">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="stack-entries" className="font-display text-xl font-semibold text-ink">
                  In this stack
                </h2>
                <span className="font-mono text-xs text-ink-muted">
                  {entries.length}/{STACK_LIMIT}
                </span>
              </div>
              <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {entries.map((entry) => {
                  const isManual = manual.some((item) => sameEntry(item, entry));
                  return (
                    <li
                      key={entryRef(entry)}
                      className="group relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-2/60"
                    >
                      <EntryTileMark entry={entry} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to="/entry/$category/$slug"
                            params={{ category: entry.category, slug: entry.slug }}
                            className="truncate text-[15px] font-medium text-ink after:absolute after:inset-0"
                          >
                            {entry.title}
                          </Link>
                          <CategoryPill>{entry.category}</CategoryPill>
                          {isManual && (
                            <span
                              className="relative z-10 inline-flex items-center gap-1 rounded-full border border-trust-review/40 bg-trust-review/10 px-1.5 py-0.5 text-[11px] text-ink"
                              title={`The install command has no file for ${clientLabel}. Open the entry for its own steps.`}
                            >
                              <TriangleAlert className="size-3" aria-hidden />
                              Manual
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-sm text-ink-muted">
                          {entry.cardDescription || entry.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${entry.title}`}
                        onClick={() =>
                          setEntries(entries.filter((item) => !sameEntry(item, entry)))
                        }
                        className="relative z-10 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-2 hover:text-ink"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {entries.length < STACK_LIMIT ? (
                <div className="mt-4">
                  <StackPicker exclude={entries} onPick={add} />
                </div>
              ) : (
                <p className="mt-3 text-sm text-ink-muted">
                  A stack holds up to {STACK_LIMIT} entries. Remove one to add another.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </PageContainer>
  );
}

function StackPicker({ exclude, onPick }: { exclude: Entry[]; onPick: (entry: Entry) => void }) {
  const [query, setQuery] = React.useState("");
  const [wanted, setWanted] = React.useState(false);
  const search = useCatalogSearch(wanted || Boolean(query));
  const results = React.useMemo(() => {
    if (!search || !query.trim()) return [];
    return search({ q: query, sort: "popular" })
      .filter((entry) => !exclude.some((item) => sameEntry(item, entry)))
      .slice(0, 8);
  }, [query, exclude, search]);

  return (
    <div className="relative">
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:border-ink">
        <SearchIcon className="size-4 text-ink-muted" aria-hidden />
        <input
          aria-label="Search entries to add"
          type="search"
          value={query}
          onFocus={() => setWanted(true)}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search entries to add"
          className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none"
        />
      </label>
      {query.trim() && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-lg border border-border bg-surface shadow-lg">
          {results.length === 0 && (
            <li className="p-3 text-sm text-ink-muted">{search ? "No matches." : "Loading…"}</li>
          )}
          {results.map((entry) => (
            <li key={entryRef(entry)}>
              <button
                type="button"
                onClick={() => {
                  onPick(entry);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2"
              >
                <Plus className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                <CategoryPill>{entry.category}</CategoryPill>
                <span className="line-clamp-1 text-ink">{entry.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
