import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import {
  CLAUDE_CONNECTOR_URL,
  CURSOR_CONNECTOR_URL,
  getIntegration,
  INTEGRATIONS,
  PUBLIC_MCP_URL,
} from "@/data/integrations";
import { IntegrationMarkTile } from "@/components/integration-marks";
import { IntegrationBlock as Block } from "@/components/integration-block";
import { IntegrationCard, IntegrationStatusDot } from "@/components/integration-card";
import { PluginApps, PluginContents, PluginPrompts } from "@/components/integration-plugin";
import { LiveVersionBadge } from "@/components/live-version-badge";
import { CopyButton } from "@/components/copy-button";
import { MCP_TOOL_FAMILIES, vscodeMcpInstallLink } from "@/lib/mcp-connect-lib";
import { integrationDateLabel, integrationKindLabel } from "@/lib/integration-labels-lib";
import { absoluteUrl } from "@/lib/seo";
import { stringifyJsonLd } from "@/lib/json-ld";
import { breadcrumbListJsonLd } from "@/lib/breadcrumb-jsonld-lib";
import { integrationAppJsonLd } from "@/lib/integration-app-jsonld-lib";
import { ogImageUrl } from "@/lib/og-image";
import { ogImageMetaTags } from "@/lib/og-meta-lib";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import {
  integrationsDetailActionAnalyticsData,
  integrationsDetailActionAnalyticsEvent,
  integrationsDetailIndexAnalyticsData,
  integrationsDetailIndexAnalyticsEvent,
  integrationsDetailInstallCopyAnalyticsData,
  integrationsDetailInstallCopyAnalyticsEvent,
  integrationsDetailRelatedAnalyticsData,
  integrationsDetailRelatedAnalyticsEvent,
  integrationsDetailIndexDestination,
  integrationsDetailRelatedDestination,
} from "@/lib/integrations-hub-cta-events";

export const Route = createFileRoute("/integrations/$slug")({
  loader: ({ params }) => {
    const integration = getIntegration(params.slug);
    if (!integration) throw notFound();
    return { integration };
  },
  head: ({ params, loaderData }) => {
    const it = loaderData?.integration;
    if (!it) return { meta: [{ title: "Integration — HeyClaude" }] };
    const url = absoluteUrl(`/integrations/${params.slug}`);
    const description = it.tagline;
    const ogImage = ogImageUrl({ title: it.name, eyebrow: "Integration", description });
    const app = integrationAppJsonLd(
      { name: it.name, description, version: it.version },
      url,
      absoluteUrl,
    );
    const breadcrumbs = breadcrumbListJsonLd([
      { name: "Integrations", item: absoluteUrl("/integrations") },
      { name: it.name, item: url },
    ]);
    return {
      meta: [
        { title: `${it.name} — HeyClaude integration` },
        { name: "description", content: description },
        { property: "og:title", content: `${it.name} — HeyClaude` },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...ogImageMetaTags(ogImage, "website"),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(app) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
      ],
    };
  },
  component: IntegrationDetail,
});

function IntegrationDetail() {
  const { integration } = Route.useLoaderData();
  const related = INTEGRATIONS.filter((i) => i.slug !== integration.slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <nav className="text-xs text-ink-muted">
        {(() => {
          const destination = integrationsDetailIndexDestination("integrations");
          if (!destination) return <span className="hover:text-ink">Integrations</span>;
          return (
            <Link
              to={destination.to}
              onClick={() =>
                trackEvent(
                  integrationsDetailIndexAnalyticsEvent(),
                  integrationsDetailIndexAnalyticsData(integration.slug, related.length),
                )
              }
              className="hover:text-ink"
            >
              Integrations
            </Link>
          );
        })()}
        <span className="mx-1.5">/</span>
        <span className="text-ink">{integration.name}</span>
      </nav>

      <header className="mt-6 flex items-start gap-5 border-b border-border pb-8">
        <IntegrationMarkTile name={integration.mark} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <IntegrationStatusDot status={integration.status} />
            <span className="eyebrow">{integration.tier}</span>
            <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              {integrationKindLabel(integration.kind)}
            </span>
          </div>
          <h1 className="mt-1 break-words font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {integration.name}
          </h1>
          <p className="mt-2 max-w-2xl text-ink-muted">{integration.tagline}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href={integration.primaryAction.href}
              {...newTabProps(integration.primaryAction.href)}
              onClick={() =>
                trackEvent(
                  integrationsDetailActionAnalyticsEvent(),
                  integrationsDetailActionAnalyticsData(
                    integration.slug,
                    "primary",
                    integration.status,
                    integration.kind,
                  ),
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-sm font-medium text-background hover:bg-ink/90"
            >
              {integration.primaryAction.label} <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            {integration.secondaryAction && (
              <a
                href={integration.secondaryAction.href}
                {...newTabProps(integration.secondaryAction.href)}
                onClick={() =>
                  trackEvent(
                    integrationsDetailActionAnalyticsEvent(),
                    integrationsDetailActionAnalyticsData(
                      integration.slug,
                      "secondary",
                      integration.status,
                      integration.kind,
                    ),
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm text-ink hover:bg-surface-2"
              >
                {integration.secondaryAction.label}
              </a>
            )}
            {integration.npmPackage ? (
              <LiveVersionBadge
                pkg={integration.npmPackage}
                fallbackVersion={integration.version}
                fallbackUpdatedAt={integration.updatedAt}
                asLink
                analyticsSurface="integrations-detail"
                className="ml-1"
              />
            ) : (
              <span className="ml-1 text-xs text-ink-muted">
                {[
                  integration.version,
                  integration.updatedAt && `Updated ${integrationDateLabel(integration.updatedAt)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
        </div>
      </header>

      <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {integration.slug === "mcp-server" && <McpConnect />}
          {integration.slug === "mcp-server" && <McpTools />}
          {integration.slug === "plugin" && <PluginPrompts />}
          {integration.slug === "plugin" && <PluginApps />}
          {integration.slug !== "mcp-server" && integration.slug !== "plugin" && (
            <Block title="What it gives you">
              <ul className="space-y-2 text-sm text-ink-muted">
                {integration.bullets.map((b: string) => (
                  <li key={b} className="flex gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink" />
                    {b}
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {integration.install && integration.install.length > 0 && (
            <Block title={integration.slug === "mcp-server" ? "Set up by hand" : "Install"}>
              <div className="space-y-3">
                {integration.install.map(
                  (i: { client: string; snippet: string; note?: string }, installIndex: number) => (
                    <div key={i.client} className="rounded-md border border-border bg-surface">
                      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
                        <span className="text-xs font-medium text-ink">{i.client}</span>
                        <CopyButton
                          value={i.snippet}
                          label="Copy"
                          event={integrationsDetailInstallCopyAnalyticsEvent()}
                          eventData={integrationsDetailInstallCopyAnalyticsData(
                            integration.slug,
                            installIndex,
                            integration.install!.length,
                            integration.status,
                            integration.kind,
                          )}
                        />
                      </div>
                      <pre className="overflow-auto p-3 font-mono text-[11px] text-ink">
                        <code>{i.snippet}</code>
                      </pre>
                      {i.note && <p className="px-3 pb-3 text-xs text-ink-muted">{i.note}</p>}
                    </div>
                  ),
                )}
              </div>
            </Block>
          )}
          {integration.slug === "plugin" && <PluginContents />}
        </div>

        <aside className="space-y-4">
          <div
            className={cn(
              "rounded-xl border border-border bg-surface p-4 text-xs leading-relaxed text-ink-muted",
              // On a phone, the plugin's own blocks have just said the same.
              integration.slug === "plugin" && "hidden lg:block",
            )}
          >
            <div className="eyebrow mb-2">Trust</div>
            {integration.trustPosture ??
              "This integration only reads the registry. Submissions and listing changes go through reviewed flows on the site."}
          </div>
          <div>
            <div className="eyebrow mb-2">Related</div>
            <div className="space-y-3">
              {related.map((r, rowIndex) => (
                <IntegrationCard
                  key={r.slug}
                  integration={r}
                  compact
                  linkDestination={integrationsDetailRelatedDestination(r.slug)}
                  onNavigate={() =>
                    trackEvent(
                      integrationsDetailRelatedAnalyticsEvent(),
                      integrationsDetailRelatedAnalyticsData(
                        integration.slug,
                        r.slug,
                        rowIndex,
                        related.length,
                      ),
                    )
                  }
                />
              ))}
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}

/** Only links that leave the site open in a new tab. */
function newTabProps(href: string) {
  return /^[/#]/.test(href) ? {} : { target: "_blank", rel: "noreferrer" };
}

const CONNECT_BUTTON =
  "inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 font-medium text-ink hover:bg-surface-2";

function McpConnect() {
  return (
    <Block title="Connect in one click">
      <div className="space-y-3 text-sm leading-relaxed text-ink-muted">
        <p>
          HeyClaude runs as a remote server at{" "}
          <code className="break-all text-ink">{PUBLIC_MCP_URL}</code>. It needs no HeyClaude
          account or API key. In Claude, ChatGPT and Codex, the{" "}
          <Link to="/integrations/$slug" params={{ slug: "plugin" }} className="text-ink underline">
            HeyClaude plugin
          </Link>{" "}
          brings it along, together with skills that find, set up and check tools.
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href={CLAUDE_CONNECTOR_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-2 font-medium text-background hover:bg-ink/90"
          >
            Add to Claude <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </a>
          <a href={CURSOR_CONNECTOR_URL} className={CONNECT_BUTTON}>
            Add to Cursor
          </a>
          <a href={vscodeMcpInstallLink(PUBLIC_MCP_URL)} className={CONNECT_BUTTON}>
            Add to VS Code
          </a>
        </div>
        <p>
          Each button opens that app and asks you to confirm the server. In Claude, if the dialog
          doesn’t open, choose <strong>Add custom connector</strong> in the connector settings and
          paste the address above. If the option is missing, your organization may need to enable
          it. For Claude Code, Codex and other clients, use the commands under{" "}
          <strong>Set up by hand</strong>.
        </p>
        <p className="font-medium text-ink">Then try asking</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Find Car Listing Check MCP and show me its source.</li>
          <li>Compare the safety and privacy notes for Car Listing Check MCP and SI Resets MCP.</li>
          <li>Recommend a tool for drafting release notes and show me how to install it.</li>
        </ul>
        <p>
          Remote tools send their inputs to HeyClaude. Leave private information out of searches and
          drafts.{" "}
          <Link to="/legal" hash="privacy" className="text-ink underline">
            How HeyClaude handles tool inputs
          </Link>
        </p>
      </div>
    </Block>
  );
}

function McpTools() {
  return (
    <Block title="Nine tools">
      <div className="grid gap-5 sm:grid-cols-2">
        {MCP_TOOL_FAMILIES.map((family) => (
          <div key={family.id}>
            <div className="eyebrow">{family.label}</div>
            <ul className="mt-2 space-y-2 text-sm text-ink-muted">
              {family.tools.map((tool) => (
                <li key={tool.name}>
                  <code className="font-mono text-xs text-ink">{tool.name}</code>
                  <span className="block">{tool.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-5 border-t border-border pt-4 text-sm text-ink-muted">
        The server also carries prompts and resources for planning a workflow. The npm package is a
        local bridge for clients that cannot reach a remote server.
      </p>
    </Block>
  );
}
