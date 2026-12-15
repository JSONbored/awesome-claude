import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Calendar } from "lucide-react";
import { useEffect, useState } from "react";
import briefPreview from "@/generated/brief-preview.json";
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
import { buildBriefStory } from "@/lib/brief-story-lib";

type PublishedBriefSummary = { number: number; periodThrough: string; title: string };

// Published (approved/sent) issues from D1. Empty until the first brief is
// approved, at which point the archive lists real persisted issues.
const loadPublishedBriefs = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedBriefSummary[]> => {
    const { listPublishedBriefs } = await import("@/lib/brief-issues.server");
    const issues = await listPublishedBriefs(24);
    return issues.map((issue) => {
      return {
        number: issue.number,
        periodThrough: issue.period_through,
        title: buildBriefStory(issue.payload).headline,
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

const { latest } = briefPreview;

function BriefPage() {
  const loaded = Route.useLoaderData();
  // The page is prerendered without D1, so the browser reads the published issues once more on mount.
  const [published, setPublished] = useState(loaded);
  // Until the browser has asked D1, an empty list means "not read yet", not "none".
  const [archiveRead, setArchiveRead] = useState(loaded.length > 0);
  useEffect(() => {
    let current = true;
    loadPublishedBriefs()
      .then((issues) => {
        if (current) setPublished(issues);
      })
      .catch(() => undefined)
      .finally(() => {
        if (current) setArchiveRead(true);
      });
    return () => {
      current = false;
    };
  }, []);
  const newest = published[0];
  const newestDestination = newest ? briefHubIssueDestination(newest.number) : null;
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <Breadcrumbs home items={[{ label: "Weekly Brief" }]} />
      <div className="mt-4 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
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

          {newest && newestDestination ? (
            <Link
              reloadDocument
              preload={false}
              to={newestDestination.to}
              params={newestDestination.params}
              onClick={() =>
                trackEvent(
                  briefHubIssueAnalyticsEvent(),
                  briefHubIssueAnalyticsData(newest.number, 0, published.length),
                )
              }
              className="group mt-8 block overflow-hidden rounded-2xl border border-ink bg-surface"
            >
              <div className="h-1.5 bg-accent" aria-hidden="true" />
              <div className="p-6 sm:p-8">
                <p className="eyebrow font-mono text-ink-subtle">
                  Latest issue · #{newest.number} · {newest.periodThrough}
                </p>
                <h2 className="mt-2 font-display text-2xl font-semibold text-ink group-hover:underline sm:text-3xl">
                  {newest.title}
                </h2>
                <span className="mt-5 inline-flex items-center rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-background dark:bg-accent dark:text-accent-ink">
                  Read issue #{newest.number} →
                </span>
              </div>
            </Link>
          ) : latest ? (
            <article className="mt-8 rounded-xl border border-border bg-surface p-6">
              <p className="eyebrow text-ink-subtle">Coming up · registry snapshot {latest.date}</p>
              <h2 className="mt-2 font-display text-2xl font-semibold text-ink">{latest.title}</h2>
              <p className="mt-2 text-sm text-ink-muted">{latest.summary}</p>
            </article>
          ) : null}

          {briefPreview.newEntries.length > 0 ? (
            <div className="mt-8">
              <BriefList
                title="Fresh in the directory"
                intro="The newest additions, candidates for the next issue."
                sectionId="new-entries"
                items={briefPreview.newEntries}
              />
            </div>
          ) : null}

          <div className="mt-12 flex items-end justify-between border-b border-border pb-3">
            <h2 className="font-display text-xl font-semibold tracking-tight text-ink">Archive</h2>
            {published.length > 0 ? (
              <span className="font-mono text-[11px] text-ink-subtle">
                {published.length} published {published.length === 1 ? "issue" : "issues"}
              </span>
            ) : null}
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
                      reloadDocument
                      preload={false}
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
              {archiveRead
                ? "Published issues will appear here after approval."
                : "Loading the archive…"}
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
              <li>· The pick of the week, with its source linked</li>
              <li>· Everything new in the directory that week</li>
              <li>· Recent picks worth a second look before you install</li>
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
  intro,
  sectionId,
  items,
}: {
  title: string;
  intro?: string;
  sectionId: BriefHubSectionId;
  items: Array<{ ref: string; title: string; reason?: string; date?: string }>;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="font-display text-base font-semibold text-ink">{title}</h2>
      {intro ? <p className="mt-1 text-xs text-ink-subtle">{intro}</p> : null}
      <ul className="mt-4 grid gap-x-6 divide-y divide-border/60 text-sm sm:grid-cols-2 sm:divide-y-0">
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
