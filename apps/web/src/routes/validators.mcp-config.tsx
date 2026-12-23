import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { CircleCheck, Star } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { EntryBrandMark } from "@/components/entry-brand-mark";
import { ListingSummaryLine } from "@/components/listing-summary-line";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { findingsSummary, SetupFindings } from "@/components/setup-findings";
import {
  checkConfig,
  variableForm,
  type ConfigReport,
  type ServerReport,
} from "@/lib/config-check-lib";
import { CONFIG_APPS, type ConfigApp } from "@/lib/config-file-lib";
import { formatCompact } from "@/lib/format";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { listingOf } from "@/lib/server-listing-lib";
import { useCatalogSearch } from "@/lib/use-catalog-search";
import type { Entry } from "@/types/registry";

const TITLE = "MCP config checker for Claude, Cursor and VS Code";
const DESCRIPTION =
  "Paste an MCP config to find mistakes, keys in plain text and packages without a fixed version, and to look up each server. Runs in your browser.";

export const Route = createFileRoute("/validators/mcp-config")({
  head: () => ({
    meta: [
      { title: `${TITLE} — HeyClaude` },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/validators/mcp-config") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/validators/mcp-config") }],
    scripts: [
      breadcrumbScript([
        { name: "Check a setup", path: "/validators" },
        { name: "MCP config", path: "/validators/mcp-config" },
      ]),
    ],
  }),
  component: McpConfigPage,
});

const EXAMPLE = `{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp"]
    },
    "linear": {
      "type": "http",
      "url": "https://mcp.linear.app/mcp"
    },
    "search": {
      "command": "npx",
      "args": ["-y", "tavily-mcp@0.2.10"],
      "env": { "TAVILY_API_KEY": "tvly-this-is-only-an-example" }
    }
  }
}`;

const CHECKS = [
  [
    "Mistakes",
    "No command and no address, a command with its arguments in it, or a comment in a file whose app reads none. The app then leaves the server out, often without a word.",
  ],
  [
    "Keys",
    "Every program on your computer can read a key in this file, and in a project it can end up in Git. The check shows the file with the name of a variable in its place.",
  ],
  ["Versions", "Without a fixed version, a command can start a release that nobody has looked at."],
  ["Addresses", "Without https, others on the way can read what you send."],
  [
    "The directory",
    "What each server is and who makes it, and whether its project is still maintained.",
  ],
] as const;

const PLACES = [
  ["Claude Code", ".mcp.json in the project, or ~/.claude.json"],
  ["Claude app", "claude_desktop_config.json, for servers on your computer alone"],
  ["Codex", "~/.codex/config.toml, or .codex/config.toml in the project"],
  ["Cursor", "~/.cursor/mcp.json, or .cursor/mcp.json in the project"],
  ["VS Code", ".mcp.json in the project, or .vscode/mcp.json in an older one"],
  [
    "Devin Desktop",
    "~/.config/devin/mcp_config.json, or Windsurf's ~/.codeium/windsurf/mcp_config.json",
  ],
  ["Gemini CLI", "~/.gemini/settings.json"],
  ["Zed", "~/.config/zed/settings.json"],
] as const;

function McpConfigPage() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<ConfigReport | null>(null);
  // What somebody chose in place of the app that the file looks like, for the next check, too.
  const [choice, setChoice] = useState<{ seen: ConfigApp; chosen: ConfigApp } | null>(null);
  const search = useCatalogSearch(Boolean(result?.servers.length));
  const servers = useMemo(() => search?.({ categories: ["mcp"] }), [search]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = checkConfig(input);
    setResult(checked.app === choice?.seen ? checkConfig(input, choice.chosen) : checked);
  }

  function choose(chosen: ConfigApp) {
    setChoice({ seen: checkConfig(input).app, chosen });
    setResult(checkConfig(input, chosen));
  }

  const total = (kind: "mistakes" | "hints") =>
    result?.servers.reduce((count, server) => count + server[kind].length, 0) ?? 0;

  return (
    <PageContainer>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          breadcrumbs={[{ label: "Check a setup", to: "/validators" }]}
          title="Check an MCP config"
          description="Paste the config of Claude, Codex, Cursor, VS Code or another app. The check runs in your browser and sends nothing."
        />
        <form className="mt-8 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-medium text-ink" htmlFor="mcp-json">
            Your config
          </label>
          <textarea
            id="mcp-json"
            value={input}
            onChange={(event) => {
              setInput(event.currentTarget.value);
              setResult(null);
            }}
            rows={12}
            required
            maxLength={100_000}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="w-full rounded-xl border border-border bg-surface p-4 font-mono text-sm text-ink"
            placeholder={'{ "mcpServers": { … } }'}
          />
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="inline-flex h-10 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:opacity-90"
            >
              Check
            </button>
            <button
              type="button"
              onClick={() => {
                setInput(EXAMPLE);
                setResult(checkConfig(EXAMPLE));
              }}
              className="inline-flex h-10 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"
            >
              Try an example
            </button>
          </div>
        </form>

        <div aria-live="polite">
          {result ? (
            <section className="mt-10 space-y-4">
              <h2 className="h-display-2 text-ink">
                {result.problem
                  ? "The check cannot read this"
                  : findingsSummary(
                      `${result.servers.length} ${result.servers.length === 1 ? "server" : "servers"}`,
                      result.mistakes.length + total("mistakes"),
                      total("hints"),
                    )}
              </h2>
              {result.problem ? null : (
                <label className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  Checked as a file of
                  <select
                    value={result.app}
                    onChange={(event) => choose(event.currentTarget.value as ConfigApp)}
                    className="h-9 rounded-md border border-border bg-surface px-2 text-sm font-medium text-ink"
                  >
                    {CONFIG_APPS.map((app) => (
                      <option key={app} value={app}>
                        {app === "Devin" ? "Devin (Windsurf)" : app}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <SetupFindings
                errors={result.problem ? [result.problem] : result.mistakes}
                warnings={[]}
              />
              {result.servers.map((server) => (
                <ServerCard
                  key={`${server.folder ?? ""} ${server.name}`}
                  server={server}
                  listing={servers && listingOf(server, servers)}
                  searched={Boolean(servers)}
                />
              ))}
              {!result.problem && !result.copy ? (
                <p className="text-sm text-ink-muted">
                  The check cannot make a copy without every key here. Take them out by hand before
                  you show the file to anybody.
                </p>
              ) : null}
              {result.copy ? (
                <details className="rounded-xl border border-border bg-surface p-5">
                  <summary className="cursor-pointer font-medium text-ink">
                    The servers without keys
                  </summary>
                  <p className="mt-2 text-sm text-ink-muted">
                    {result.hidden
                      ? `${result.hidden} ${result.hidden === 1 ? "value is" : "values are"} replaced.`
                      : "The check found no key in them."}{" "}
                    Look it over before you share it, because the check does not know every kind of
                    key.
                  </p>
                  <pre className="mt-3 overflow-x-auto rounded-md bg-background p-3 text-xs text-ink">
                    <code>{result.copy}</code>
                  </pre>
                  <CopyButton value={result.copy} label="Copy without keys" className="mt-3" />
                  {result.hidden ? (
                    <p className="mt-3 text-sm text-ink-muted">{variableNote(result)}</p>
                  ) : null}
                </details>
              ) : null}
            </section>
          ) : null}
        </div>

        <section className="mt-14">
          <h2 className="h-display-2 text-ink">What it looks at</h2>
          <dl className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {CHECKS.map(([name, text]) => (
              <div key={name} className="gap-4 px-5 py-4 sm:flex">
                <dt className="w-32 shrink-0 font-medium text-ink">{name}</dt>
                <dd className="mt-1 text-sm text-ink-muted sm:mt-0">{text}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            It reads the text alone. It does not start a server, and a clean result is no proof that
            one is safe.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="h-display-2 text-ink">Where your config is</h2>
          <dl className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {PLACES.map(([app, place]) => (
              <div key={app} className="gap-4 px-5 py-3 sm:flex">
                <dt className="w-32 shrink-0 font-medium text-ink">{app}</dt>
                <dd className="break-words font-mono text-xs leading-6 text-ink-muted">{place}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            To check all of them at once, with your skills and hooks, ask your agent. The{" "}
            <Link
              to="/integrations/$slug"
              params={{ slug: "plugin" }}
              className="text-ink underline underline-offset-4"
            >
              HeyClaude plugin
            </Link>{" "}
            has a skill for it.
          </p>
        </section>
      </div>
    </PageContainer>
  );
}

/** What to do with the names that stand in place of the keys. */
function variableNote({ app, copy }: ConfigReport) {
  const name = app === "Claude app" ? "The Claude app" : app;
  if (variableForm(app, /"mcpServers"/.test(copy) ? "mcpServers" : "servers"))
    return `${name} puts in the variables of the environment that it starts in. Set them there, and this works as your own file.`;
  return app === "Codex"
    ? "Codex replaces no variables in this file. It takes their names in env_vars, or in bearer_token_env_var for an address."
    : `${name} replaces no variables, so in your own file the keys have to stay.`;
}

const RUNS: Record<ServerReport["runs"], string> = {
  here: "Runs on your computer",
  near: "Runs at an address on your computer or in your network",
  elsewhere: "Runs elsewhere, and gets what your agent sends it",
  nowhere: "Cannot start",
};

function ServerCard({
  server,
  listing,
  searched,
}: {
  server: ServerReport;
  listing: Entry | undefined;
  searched: boolean;
}) {
  const clean = !server.mistakes.length && !server.hints.length;
  return (
    <article className="space-y-4 rounded-xl border border-border bg-surface p-5">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-ink">{server.name}</h3>
          {clean ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-trust-trusted">
              <CircleCheck className="size-4" aria-hidden /> No findings
            </span>
          ) : null}
        </div>
        <p className="mt-1 break-words text-sm text-ink-muted">
          {RUNS[server.runs]}
          {server.folder ? `, for ${server.folder} alone` : ""}
        </p>
        <code className="mt-2 block break-all rounded-md bg-background px-3 py-2 text-xs text-ink">
          {server.url || server.words.join(" ") || "—"}
        </code>
      </div>
      <SetupFindings errors={server.mistakes} warnings={server.hints} />
      {listing ? (
        <div className="flex items-start gap-3 border-t border-border pt-4">
          {/* No logo: its address would tell which server this is, and the page sends nothing. */}
          <EntryBrandMark entry={listing} src="" size="md" className="size-9 rounded-lg" />
          <div className="min-w-0 flex-1">
            <Link
              to="/entry/$category/$slug"
              params={{ category: listing.category, slug: listing.slug }}
              className="font-medium text-ink hover:underline"
            >
              {listing.title}
            </Link>
            <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">
              {listing.cardDescription ?? listing.description}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3">
              <ListingSummaryLine entry={listing} flag={resourceCardFlag(listing)} />
              {typeof listing.repoStats?.stars === "number" ? (
                <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                  <Star className="size-3" aria-hidden /> {formatCompact(listing.repoStats.stars)}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <p className="border-t border-border pt-4 text-sm text-ink-muted">
          {searched ? (
            <>
              Not in the directory, which says nothing about it.{" "}
              <Link to="/submit" className="text-ink underline underline-offset-4">
                Add it
              </Link>{" "}
              if it is public and others could use it.
            </>
          ) : (
            "Looking it up in the directory…"
          )}
        </p>
      )}
    </article>
  );
}
