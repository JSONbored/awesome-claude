import * as React from "react";
import { createFileRoute, Link, stripSearchParams, useHydrated } from "@tanstack/react-router";
import { Plus, Search as SearchIcon, X } from "lucide-react";
import { z } from "zod";

import { CategoryPill } from "@/components/badges";
import { CopyButton } from "@/components/copy-button";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { ENTRIES } from "@/data/entries";
import { search } from "@/data/search";
import { resolveCompareParam } from "@/lib/compare-selection";
import { entryRef, sameEntry } from "@/lib/entry-identity";
import { absoluteUrl } from "@/lib/seo";
import {
  STACK_CLIENTS,
  STACK_LIMIT,
  isStackClient,
  sanitizeStackName,
  splitStackByClient,
  stackCategoryCounts,
  stackInstallCommand,
  stackPath,
  type StackClient,
} from "@/lib/stack-lib";
import { staticSearchScript } from "@/lib/static-search";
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

export const Route = createFileRoute("/stack")({
  validateSearch: searchSchema,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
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

  const entries = React.useMemo(() => resolveCompareParam(ENTRIES, sp.ids, STACK_LIMIT), [sp.ids]);
  const name = sanitizeStackName(sp.name);
  const client: StackClient = isStackClient(sp.client) ? sp.client : "claude-code";
  const { installable, manual } = splitStackByClient(entries, client);
  const command = stackInstallCommand(entries, client);
  const counts = stackCategoryCounts(entries);
  const clientLabel = STACK_CLIENTS.find((item) => item.id === client)?.label ?? client;

  const setEntries = (next: Entry[]) =>
    navigate({
      search: { ...requested, ids: next.map(entryRef).join(",") },
      replace: true,
    });

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[{ label: "Directory", to: "/browse" }]}
        eyebrow={entries.length ? `${entries.length} of ${STACK_LIMIT} entries` : "Stacks"}
        title={name || "Stack"}
        description={
          entries.length ? (
            <>
              {counts.map((item) => `${item.count} ${item.category}`).join(", ")}. Share this page’s
              link, or install the set with one command.
            </>
          ) : (
            DESCRIPTION
          )
        }
      />

      {entries.length > 0 && (
        <section aria-labelledby="stack-install" className="mt-8 max-w-3xl">
          <h2 id="stack-install" className="h-display-2 text-ink">
            Install
          </h2>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Coding agent">
            {STACK_CLIENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === client}
                onClick={() =>
                  navigate({ search: { ...requested, client: item.id }, replace: true })
                }
                className={cn(
                  "h-8 rounded-md border px-3 text-xs transition-colors",
                  item.id === client
                    ? "border-ink bg-ink text-background"
                    : "border-border bg-surface text-ink-muted hover:border-ink/20 hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {command ? (
            <>
              <pre className="mt-3 overflow-x-auto rounded-lg border border-border bg-surface p-3 text-xs text-ink">
                <code>{command}</code>
              </pre>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <CopyButton value={command} label="Copy command" />
                <CopyButton value={absoluteUrl(stackPath(entries, name))} label="Copy stack link" />
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                The command prints every file it would write for {clientLabel} and changes nothing.
                Read the plan, then run it again with <code>--write</code>. It never replaces a file
                or server entry that already exists with different content.
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">
              None of these entries has a file {clientLabel} loads. Open each entry for its own
              steps.
            </p>
          )}
          {command && manual.length > 0 && (
            <p className="mt-2 text-sm text-ink-muted">
              {installable.length} of {entries.length} install this way for {clientLabel}. The rest
              are marked below; open them for their own steps.
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="stack-entries" className="mt-10 max-w-3xl">
        <h2 id="stack-entries" className="h-display-2 text-ink">
          Entries
        </h2>
        {entries.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">
            {sp.ids
              ? "None of the entries in this link is in the directory any more. Add entries below to start a new stack."
              : "Add entries below. The link updates as you go, and nothing is saved on our side: the link is the stack."}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
            {entries.map((entry) => {
              const isManual = manual.some((item) => sameEntry(item, entry));
              return (
                <li key={entryRef(entry)} className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CategoryPill>{entry.category}</CategoryPill>
                      <Link
                        to="/entry/$category/$slug"
                        params={{ category: entry.category, slug: entry.slug }}
                        className="text-sm font-medium text-ink hover:underline"
                      >
                        {entry.title}
                      </Link>
                      {isManual && (
                        <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-ink-muted">
                          Manual steps for {clientLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-ink-muted">
                      {entry.cardDescription || entry.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${entry.title}`}
                    onClick={() => setEntries(entries.filter((item) => !sameEntry(item, entry)))}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-2 hover:text-ink"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {entries.length < STACK_LIMIT ? (
          <StackPicker exclude={entries} onPick={(entry) => setEntries([...entries, entry])} />
        ) : (
          <p className="mt-3 text-sm text-ink-muted">
            A stack holds up to {STACK_LIMIT} entries. Remove one to add another.
          </p>
        )}
      </section>
    </PageContainer>
  );
}

function StackPicker({ exclude, onPick }: { exclude: Entry[]; onPick: (entry: Entry) => void }) {
  const [query, setQuery] = React.useState("");
  const results = React.useMemo(() => {
    if (!query.trim()) return [];
    return search({ q: query, sort: "popular" })
      .filter((entry) => !exclude.some((item) => sameEntry(item, entry)))
      .slice(0, 8);
  }, [query, exclude]);

  return (
    <div className="mt-4">
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-3 focus-within:border-ink sm:max-w-md">
        <SearchIcon className="size-4 text-ink-muted" aria-hidden />
        <input
          aria-label="Search entries to add"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search entries to add"
          className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none"
        />
      </label>
      {query.trim() && (
        <ul className="mt-2 max-h-72 overflow-auto rounded-lg border border-border bg-surface sm:max-w-md">
          {results.length === 0 && <li className="p-3 text-sm text-ink-muted">No matches.</li>}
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
