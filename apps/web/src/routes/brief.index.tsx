import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Calendar } from "lucide-react";
import { useEffect, useState } from "react";
import { BRIEF_ISSUES, WEEKLY_BRIEF } from "@/data/entries";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { trackEvent } from "@/lib/analytics";
import {
  briefEntryAnalyticsEvent,
  briefHubEntryAnalyticsData,
  briefHubIssueAnalyticsData,
  briefHubIssueAnalyticsEvent,
  briefIssueHubAnalyticsData,
  briefIssueHubAnalyticsEvent,
  briefHubIssueDestination,
  type BriefHubSectionId,
} from "@/lib/brief-entry-cta-events";
import { absoluteUrl } from "@/lib/seo";
import { breadcrumbScript } from "@/lib/seo-jsonld";
import { stringifyJsonLd } from "@/lib/json-ld";
import { briefItemListJsonLd } from "@/lib/brief-jsonld-lib";

type PublishedBriefSummary = { number: number; periodThrough: string; title: string };

// Published (approved/sent) issues from D1. Empty until the first brief is
// approved, at which point the archive lists real persisted issues.
const loadPublishedBriefs = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedBriefSummary[]> => {
    const { listPublishedBriefs } = await import("@/lib/brief-issues.server");
    const issues = await listPublishedBriefs(24);
    return issues.map((issue) => {
      const payload = issue.payload as { title?: string };
      return {
        number: issue.number,
        periodThrough: issue.period_through,
        title: typeof payload.title === "string" ? payload.title : `Weekly Brief #${issue.number}`,
      };
    });
  },
);

export const Route = createFileRoute("/brief/")({
  loader: () => loadPublishedBriefs(),
  head: ({ loaderData }) => ({
    meta: [
      { title: "Weekly Brief — HeyClaude" },
      {
        name: "description",
        content: "Weekly Brief on Claude Code, MCP, agents, and reviewed workflows.",
      },
      { property: "og:title", content: "HeyClaude Weekly Brief" },
      {
        property: "og:description",
        content: "Reviewed picks, what shipped, and what to watch. No hype.",
      },
      { property: "og:url", content: absoluteUrl("/brief") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/brief") }],
    scripts: [
      breadcrumbScript([{ name: "Weekly Brief", path: "/brief" }]),
      ...(loaderData?.length
        ? [
            {
              type: "application/ld+json",
              children: stringifyJsonLd(
                briefItemListJsonLd(
                  loaderData.map((issue) => ({
                    title: issue.title,
                    date: issue.periodThrough,
                    url: absoluteUrl(`/brief/${issue.number}`),
                  })),
                ),
              ),
            },
          ]
        : []),
    ],
  }),
  component: BriefPage,
});

const latest = BRIEF_ISSUES[0];

function BriefPage() {
  const loaded = Route.useLoaderData();
  // The page is prerendered without D1, so the browser reads the published issues once more on mount.
  const [published, setPublished] = useState(loaded);
  useEffect(() => {
    let current = true;
    loadPublishedBriefs()
      .then((issues) => {
        if (current) setPublished(issues);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <Breadcrumbs home items={[{ label: "Weekly Brief" }]} />
      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-1.5">
            <Calendar className="h-3 w-3" /> Weekly Brief
          </div>
          <h1 className="mt-2 h-display-1 text-ink text-balance">
            One concise read on Claude workflows.
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-base text-ink-muted sm:text-lg">
            Reviewed picks, what shipped, and what to watch. Sundays. No hype, no listicle filler.
          </p>

          {latest ? (
            <article className="mt-8 rounded-xl border border-border bg-surface p-6">
              <p className="eyebrow text-ink-subtle">Registry preview · {latest.date}</p>
              <h2 className="mt-2 font-display text-2xl font-semibold text-ink">{latest.title}</h2>
              <p className="mt-2 text-sm text-ink-muted">{latest.summary}</p>
            </article>
          ) : null}

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <BriefList
              title="New in the registry"
              sectionId="new-entries"
              items={WEEKLY_BRIEF.newEntries}
            />
            <BriefList
              title="Trusted installs"
              sectionId="trusted-installs"
              items={WEEKLY_BRIEF.trustedInstalls}
            />
            <BriefList
              title="Source-backed picks"
              sectionId="source-backed-picks"
              items={WEEKLY_BRIEF.sourceBackedPicks}
            />
          </div>

          <div className="mt-12 flex items-end justify-between border-b border-border pb-3">
            <h2 className="font-display text-xl font-semibold tracking-tight text-ink">Archive</h2>
            <span className="font-mono text-[11px] text-ink-subtle">
              {published.length} published {published.length === 1 ? "issue" : "issues"}
            </span>
          </div>
          {published.length > 0 ? (
            <ol className="mt-4 space-y-3 stagger-children">
              {published.map((issue: PublishedBriefSummary, rowIndex: number) => {
                const destination = briefHubIssueDestination(issue.number);
                if (!destination) return null;
                return (
                  <li
                    key={issue.number}
                    className="group hover-lift rounded-xl border border-border bg-surface p-5 transition-[border-color,background-color] duration-200 ease-out hover:border-ink/20 hover:bg-surface-2"
                  >
                    <Link
                      to={destination.to}
                      params={destination.params}
                      onClick={() =>
                        trackEvent(
                          briefHubIssueAnalyticsEvent(),
                          briefHubIssueAnalyticsData(issue.number, rowIndex, published.length),
                        )
                      }
                      className="block"
                    >
                      <div className="flex items-center justify-between text-xs text-ink-subtle">
                        <span className="font-mono">
                          Issue #{String(issue.number).padStart(2, "0")}
                        </span>
                        <span>{issue.periodThrough}</span>
                      </div>
                      <h3 className="mt-2 font-display text-lg font-semibold text-ink transition-colors duration-200 ease-out group-hover:text-ink-hover">
                        {issue.title}
                      </h3>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-4 text-sm text-ink-muted">
              Published issues will appear here after approval.
            </p>
          )}
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <NewsletterInline
            variant="card"
            title="Subscribe"
            description="Free, weekly, one read. Reviewed Claude workflow picks delivered every Sunday."
            cadence="Weekly · Sundays"
            source="brief"
          />
          <div className="mt-5 rounded-xl border border-border bg-surface p-5 text-xs text-ink-muted">
            <div className="eyebrow mb-2">What to expect</div>
            <ul className="space-y-1.5">
              <li>· 5–7 reviewed picks across MCP, skills, hooks, and commands</li>
              <li>· What changed in the registry this week</li>
              <li>· One workflow walkthrough worth stealing</li>
              <li>· Open roles from teams building with Claude</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function BriefList({
  title,
  sectionId,
  items,
}: {
  title: string;
  sectionId: BriefHubSectionId;
  items: Array<{ ref: string; title: string; reason?: string; date?: string }>;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="font-display text-base font-semibold text-ink">{title}</h2>
      <ul className="mt-4 divide-y divide-border/60 text-sm">
        {items.map((item, rowIndex) => (
          <li key={item.ref} className="py-3 first:pt-0 last:pb-0">
            <a
              href={`/entry/${item.ref}`}
              onClick={() =>
                trackEvent(
                  briefEntryAnalyticsEvent(),
                  briefHubEntryAnalyticsData(item.ref, sectionId, rowIndex, items.length),
                )
              }
              className="font-medium text-ink hover:underline"
            >
              {item.title}
            </a>
            <div className="mt-1 font-mono text-[11px] text-ink-subtle">{item.ref}</div>
            {(item.reason || item.date) && (
              <p className="mt-1.5 text-xs text-ink-muted">{item.reason ?? item.date}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
