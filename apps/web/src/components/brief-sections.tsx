// Renders a persisted Weekly Brief for the /brief/$number archive pages from the
// same editorial model the email uses (lib/brief-story-lib.ts): the pick of the
// week, what else is new, recent picks worth a second look, and jobs. Tolerant
// of partial payloads from older issues.

import { useRef } from "react";
import { trackEvent } from "@/lib/analytics";
import {
  briefEntryAnalyticsEvent,
  briefIssueEntryAnalyticsData,
  parseBriefEntryRef,
  type BriefIssueSectionId,
} from "@/lib/brief-entry-cta-events";
import {
  buildBriefStory,
  storyCategoryLabel,
  type BriefStoryItem,
  type BriefStoryPayloadItem,
} from "@/lib/brief-story-lib";
import type { SponsorCreative } from "@/lib/sponsor-lib";
import { trackSponsorClick, useSponsorImpression } from "@/lib/sponsor-placement";

export type BriefSectionItem = BriefStoryPayloadItem & { reasons?: string[] };

export type BriefSectionsData = {
  newEntries?: BriefSectionItem[];
  sourceBacked?: BriefSectionItem[];
  saferInstalls?: BriefSectionItem[];
  notableChanges?: BriefSectionItem[];
  jobs?: BriefSectionItem[];
};

function shortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (!iso || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function meta(item: BriefStoryItem): string {
  return [
    storyCategoryLabel(item.category),
    item.dateAdded ? `added ${shortDate(item.dateAdded)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function track(
  item: BriefStoryItem,
  sectionId: BriefIssueSectionId,
  index: number,
  count: number,
  issueNumber: number,
) {
  const entryRef = parseBriefEntryRef(item.url);
  if (!entryRef) return;
  trackEvent(
    briefEntryAnalyticsEvent(),
    briefIssueEntryAnalyticsData(entryRef, sectionId, index, count, issueNumber),
  );
}

function SourceLink({ item, className }: { item: BriefStoryItem; className: string }) {
  if (!item.sourceUrl) return null;
  return (
    <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className={className}>
      View source ↗
    </a>
  );
}

function ArchivedPick({ item, job = false }: { item: BriefStoryItem; job?: boolean }) {
  return (
    <div>
      <p className="font-medium text-ink">{item.title}</p>
      <p className="mt-1 text-sm text-ink-muted">
        {job ? "No longer on the jobs board." : "No longer listed."}{" "}
        <a href={job ? "/jobs" : "/browse"} className="underline underline-offset-4">
          {job ? "See current roles" : "Browse current resources"}
        </a>
      </p>
    </div>
  );
}

function LeadPick({ item, issueNumber }: { item: BriefStoryItem; issueNumber: number }) {
  if (!item.url)
    return (
      <div className="rounded-xl border border-border bg-surface p-5">
        <ArchivedPick item={item} />
      </div>
    );
  return (
    <section
      aria-labelledby="brief-lead"
      className="overflow-hidden rounded-2xl border border-ink bg-surface"
    >
      <div className="h-1.5 bg-accent" aria-hidden="true" />
      <div className="p-6 sm:p-8">
        <div className="eyebrow font-mono text-ink-subtle">Pick of the week · {meta(item)}</div>
        <h2
          id="brief-lead"
          className="mt-2 font-display text-2xl font-semibold text-ink sm:text-3xl"
        >
          <a
            href={item.url}
            onClick={() => track(item, "lead", 0, 1, issueNumber)}
            className="hover:underline"
          >
            {item.title}
          </a>
        </h2>
        {item.description ? (
          <p className="mt-3 max-w-2xl text-pretty text-base text-ink-muted">{item.description}</p>
        ) : null}
        {item.tags.length ? (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Why it made the cut">
            {item.tags.map((tag) => (
              <li key={tag} className="rounded-full bg-surface-2 px-3 py-1 text-xs text-ink-muted">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <a
            href={item.url}
            onClick={() => track(item, "lead", 0, 1, issueNumber)}
            className="inline-flex items-center rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-background hover:opacity-90 dark:bg-accent dark:text-accent-ink"
          >
            Open the entry →
          </a>
          <SourceLink item={item} className="text-sm text-ink-muted underline hover:text-ink" />
        </div>
      </div>
    </section>
  );
}

// A sponsor stored with the issue when it was approved, so the archive keeps
// the sponsors that ran in it. Labelled, quiet, and linked with rel="sponsored".
function SponsorBlock({ sponsor }: { sponsor: SponsorCreative }) {
  const block = useRef<HTMLElement>(null);
  useSponsorImpression(block, sponsor.campaign, "brief");
  return (
    <aside
      ref={block}
      aria-label="Sponsored placement"
      className="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="eyebrow font-mono text-ink-subtle">Sponsored</p>
        <a
          href={sponsor.href}
          rel="sponsored"
          onClick={() => trackSponsorClick(sponsor.campaign, "brief")}
          className="mt-1 block font-display text-lg font-semibold text-ink hover:underline"
        >
          {sponsor.name}
        </a>
        <p className="mt-1 text-sm text-ink-muted">{sponsor.description}</p>
      </div>
      <a
        href={sponsor.href}
        rel="sponsored"
        onClick={() => trackSponsorClick(sponsor.campaign, "brief")}
        className="shrink-0 text-sm text-ink-muted underline hover:text-ink"
      >
        Visit sponsor ↗
      </a>
    </aside>
  );
}

function SectionHeading({ id, label, intro }: { id: string; label: string; intro: string }) {
  return (
    <div className="mb-4">
      <h2 id={id} className="font-display text-xl font-semibold text-ink">
        {label}
      </h2>
      <p className="mt-1 text-sm text-ink-subtle">{intro}</p>
    </div>
  );
}

function FreshGrid({ items, issueNumber }: { items: BriefStoryItem[]; issueNumber: number }) {
  return (
    <section aria-labelledby="brief-fresh">
      <SectionHeading
        id="brief-fresh"
        label="Also new this week"
        intro="Fresh in the directory, each with its source linked."
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((item, index) =>
          !item.url ? (
            <li key={item.key} className="rounded-xl border border-border bg-surface p-5">
              <ArchivedPick item={item} />
            </li>
          ) : (
            <li
              key={item.key}
              className="flex flex-col rounded-xl border border-border bg-surface p-5"
            >
              <div className="eyebrow font-mono text-ink-subtle">{meta(item)}</div>
              <a
                href={item.url}
                onClick={() => track(item, "newEntries", index, items.length, issueNumber)}
                className="mt-1.5 font-display text-lg font-semibold text-ink hover:underline"
              >
                {item.title}
              </a>
              {item.description ? (
                <p className="mt-1.5 line-clamp-3 text-sm text-ink-muted">{item.description}</p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-ink-subtle">
                <span>{item.tags.join(" · ")}</span>
                <SourceLink item={item} className="underline hover:text-ink" />
              </div>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function NumberedList({
  id,
  label,
  intro,
  items,
  sectionId,
  issueNumber,
}: {
  id: string;
  label: string;
  intro: string;
  items: BriefStoryItem[];
  sectionId: BriefIssueSectionId;
  issueNumber: number;
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id} label={label} intro={intro} />
      <ol className="divide-y divide-border rounded-xl border border-border bg-surface">
        {items.map((item, index) => (
          <li key={item.key} className="flex gap-4 px-5 py-4">
            <span className="w-6 shrink-0 pt-0.5 font-mono text-xs font-bold text-ink-subtle">
              {String(index + 1).padStart(2, "0")}
            </span>
            {!item.url ? (
              <ArchivedPick item={item} job={sectionId === "jobs"} />
            ) : (
              <div className="min-w-0">
                <a
                  href={item.url}
                  onClick={() => {
                    if (sectionId !== "jobs")
                      track(item, sectionId, index, items.length, issueNumber);
                  }}
                  className="font-medium text-ink hover:underline"
                >
                  {item.title}
                </a>
                <p className="mt-0.5 text-sm text-ink-muted">
                  <span className="font-mono text-[11px] uppercase tracking-wide text-ink-subtle">
                    {storyCategoryLabel(item.category)}
                  </span>
                  {item.description ? ` — ${item.description}` : ""}
                </p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function BriefSections({
  sections,
  unavailable = [],
  sponsors = [],
  issueNumber,
}: {
  sections: BriefSectionsData;
  unavailable?: string[];
  sponsors?: SponsorCreative[];
  issueNumber: number;
}) {
  const story = buildBriefStory({ sections, sponsors });
  for (const item of [story.lead, ...story.fresh, ...story.picks, ...story.jobs]) {
    if (item && unavailable.includes(item.url)) item.url = "";
  }
  const sponsorBlock = story.sponsors.length ? (
    <div className="space-y-3">
      {story.sponsors.map((sponsor) => (
        <SponsorBlock key={sponsor.campaign} sponsor={sponsor} />
      ))}
    </div>
  ) : null;
  if (!story.lead && story.picks.length === 0 && story.jobs.length === 0) {
    return (
      <div className="space-y-10">
        {sponsorBlock}
        <p className="text-sm text-ink-muted">No notable activity in this issue.</p>
      </div>
    );
  }
  return (
    <div className="space-y-10">
      {story.lead ? <LeadPick item={story.lead} issueNumber={issueNumber} /> : null}
      {sponsorBlock}
      {story.fresh.length ? <FreshGrid items={story.fresh} issueNumber={issueNumber} /> : null}
      {story.picks.length ? (
        <NumberedList
          id="brief-picks"
          label="Worth a second look"
          intro="Recent additions with upstream source or docs you can check before installing."
          items={story.picks}
          sectionId="picks"
          issueNumber={issueNumber}
        />
      ) : null}
      {story.jobs.length ? (
        <NumberedList
          id="brief-jobs"
          label="Jobs from this issue"
          intro="Claude and agent roles that were open when this issue was drafted."
          items={story.jobs}
          sectionId="jobs"
          issueNumber={issueNumber}
        />
      ) : null}
    </div>
  );
}
