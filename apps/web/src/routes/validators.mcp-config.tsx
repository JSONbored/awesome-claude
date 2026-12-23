import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { CircleCheck, Star } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { EntryTileMark } from "@/components/entry-tile-mark";
import { ListingSummaryLine } from "@/components/listing-summary-line";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { findingsSummary, SetupFindings } from "@/components/setup-findings";
import { trackEvent } from "@/lib/analytics";
import { formatCompact } from "@/lib/format";
import {
  validateMcpConfigText,
  type McpConfigServerReport,
  type McpConfigValidation,
} from "@/lib/mcp-config-validator";
import { resourceCardFlag } from "@/lib/resource-card-summary-lib";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { listingOf, serverLine } from "@/lib/server-listing-lib";
import { useCatalogSearch } from "@/lib/use-catalog-search";
import {
  validatorsCheckAnalyticsData,
  validatorsCheckAnalyticsEvent,
} from "@/lib/validators-tools-cta-events";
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
  ["Claude Code", ".mcp.json in the project, or mcpServers in ~/.claude.json"],
  ["Claude app", "claude_desktop_config.json, for servers on your computer alone"],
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
  const [result, setResult] = useState<McpConfigValidation | null>(null);
  const search = useCatalogSearch(Boolean(result?.servers.length));
  const servers = useMemo(() => search?.({ categories: ["mcp"] }), [search]);

  function check(text: string) {
    const checked = validateMcpConfigText(text);
    trackEvent(
      validatorsCheckAnalyticsEvent(),
      validatorsCheckAnalyticsData(
        "mcp-config",
        checked.servers.length,
        checked.errors.length,
        checked.warnings.length,
      ),
    );
    setResult(checked);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    check(input);
  }

  // Those of a server stand at the server.
  const ofServers = new Set(
    result?.servers.flatMap(({ name, errors, warnings }) =>
      [...errors, ...warnings].map((text) => `${name}: ${text}`),
    ),
  );
  const general = (texts: string[] = []) => texts.filter((text) => !ofServers.has(text));

  return (
    <PageContainer>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          breadcrumbs={[{ label: "Check a setup", to: "/validators" }]}
          title="Check an MCP config"
          description="Paste the config of Claude, Cursor, VS Code or another app. The check runs in your browser and sends nothing."
        />
        <form className="mt-8 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-medium text-ink" htmlFor="mcp-json">
            MCP configuration JSON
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
                check(EXAMPLE);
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
                {result.servers.length
                  ? findingsSummary(
                      `${result.servers.length} ${result.servers.length === 1 ? "server" : "servers"}`,
                      result.errors.length,
                      result.warnings.length,
                    )
                  : "The check cannot read this"}
              </h2>
              <SetupFindings errors={general(result.errors)} warnings={general(result.warnings)} />
              {result.servers.map((server) => (
                <ServerCard
                  key={server.name}
                  server={server}
                  listing={servers && listingOf(server, servers)}
                  searched={Boolean(servers)}
                />
              ))}
              {result.fixedConfigText ? (
                <details className="rounded-xl border border-border bg-surface p-5">
                  <summary className="cursor-pointer font-medium text-ink">
                    The same config without keys
                  </summary>
                  <p className="mt-2 text-sm text-ink-muted">
                    {result.redactedSecretCount
                      ? `${result.redactedSecretCount} ${result.redactedSecretCount === 1 ? "value is" : "values are"} replaced with the name of a variable. Look it over before you share it, because the check does not know every kind of key.`
                      : "The check found no key in it."}
                  </p>
                  <pre className="mt-3 overflow-x-auto rounded-md bg-background p-3 text-xs text-ink">
                    <code>{result.fixedConfigText}</code>
                  </pre>
                  <CopyButton
                    value={result.fixedConfigText}
                    label="Copy without keys"
                    className="mt-3"
                  />
                  {result.redactedSecretCount ? (
                    <p className="mt-3 text-sm text-ink-muted">
                      Claude Code, VS Code and Gemini CLI read a variable as{" "}
                      <code className="text-ink">{"${NAME}"}</code>, Cursor and Devin Desktop as{" "}
                      <code className="text-ink">{"${env:NAME}"}</code>. The Claude app reads none,
                      so there the key has to stay in the file.
                    </p>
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

const RUNS: Record<McpConfigServerReport["transport"], string> = {
  stdio: "Runs on your computer",
  remote: "Runs elsewhere, and gets what your agent sends it",
  unknown: "Cannot start",
};

function ServerCard({
  server,
  listing,
  searched,
}: {
  server: McpConfigServerReport;
  listing: Entry | undefined;
  searched: boolean;
}) {
  const clean = !server.errors.length && !server.warnings.length;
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
        <p className="mt-1 text-sm text-ink-muted">{RUNS[server.transport]}</p>
        <code className="mt-2 block break-all rounded-md bg-background px-3 py-2 text-xs text-ink">
          {serverLine(server) || "—"}
        </code>
      </div>
      <SetupFindings errors={server.errors} warnings={server.warnings} />
      {listing ? (
        <div className="flex items-start gap-3 border-t border-border pt-4">
          <EntryTileMark entry={listing} />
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
