/**
 * Pure editorial model for a persisted Weekly Brief.
 *
 * The stored payload (buildWeeklyBrief) is a set of overlapping, metadata-ranked
 * lists. Readers want one story: what is new, the one pick worth opening first,
 * and a short list of recent picks they have not seen yet in this issue. This
 * module turns the payload into that story once, so the email and the public
 * archive page say the same thing in the same order. No network, no module
 * state: the same payload always yields the same model.
 */

import { parseSponsorSnapshots, type SponsorCreative } from "@/lib/sponsor-lib";

export type BriefStoryItem = {
  key: string;
  title: string;
  url: string;
  description: string;
  category: string;
  dateAdded: string;
  sourceUrl: string;
  sourceBacked: boolean;
  hasSafetyNotes: boolean;
  hasPrivacyNotes: boolean;
  packageVerified: boolean;
  /** Why the generator picked it, in reader words ("Source-backed", "Clear install path"). */
  tags: string[];
};

export type BriefStoryPayloadItem = {
  key?: string;
  title?: string;
  url?: string;
  description?: string;
  category?: string;
  dateAdded?: string;
  sourceUrls?: string[];
  safetyNotesCount?: number;
  privacyNotesCount?: number;
  packageVerified?: boolean;
};

export type BriefStoryPayload = {
  summary?: { totalEntries?: number };
  sections?: Record<string, BriefStoryPayloadItem[] | undefined>;
  /** The sponsors booked for the issue's send time, stored when the issue is approved. */
  sponsors?: unknown;
  /** The single sponsor stored by issues approved before several could run. */
  sponsor?: unknown;
};

export type BriefStory = {
  lead: BriefStoryItem | null;
  /** New this week, after the lead. */
  fresh: BriefStoryItem[];
  /** Recent source-backed picks and clear installs not already shown above, newest first. */
  picks: BriefStoryItem[];
  jobs: BriefStoryItem[];
  /** Labelled sponsor blocks, shown after the pick of the week; empty when no booking covered the issue. */
  sponsors: SponsorCreative[];
  newCount: number;
  totalEntries: number;
  /** A concrete headline naming what shipped, for the h1 and subject line. */
  headline: string;
};

export const STORY_CATEGORY_LABELS: Record<string, string> = {
  mcp: "MCP server",
  agents: "Agent",
  skills: "Skill",
  plugins: "Plugin",
  commands: "Command",
  hooks: "Hook",
  rules: "Rule",
  statuslines: "Statusline",
  guides: "Guide",
  tools: "Tool",
  collections: "Collection",
  jobs: "Job",
};

/** Upper bound on recent picks so an issue stays a five-minute read. */
export const MAX_PICKS = 8;

export function storyCategoryLabel(category: string): string {
  if (!category) return "";
  if (Object.hasOwn(STORY_CATEGORY_LABELS, category)) return STORY_CATEGORY_LABELS[category];
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function firstHttpUrl(urls: unknown): string {
  if (!Array.isArray(urls)) return "";
  for (const candidate of urls) {
    const url = text(candidate);
    if (/^https:\/\//i.test(url)) return url;
  }
  return "";
}

function toStoryItem(
  raw: BriefStoryPayloadItem | undefined,
  extraTag?: string,
): BriefStoryItem | null {
  if (!raw || typeof raw !== "object") return null;
  const title = text(raw.title);
  const url = text(raw.url);
  if (!title || !url) return null;
  const category = text(raw.category);
  const sourceUrl = firstHttpUrl(raw.sourceUrls);
  const item: BriefStoryItem = {
    key: text(raw.key) || url,
    title,
    url,
    description: text(raw.description),
    category,
    dateAdded: /^\d{4}-\d{2}-\d{2}/.test(text(raw.dateAdded))
      ? text(raw.dateAdded).slice(0, 10)
      : "",
    sourceUrl,
    sourceBacked: Boolean(sourceUrl),
    hasSafetyNotes: (raw.safetyNotesCount ?? 0) > 0,
    hasPrivacyNotes: (raw.privacyNotesCount ?? 0) > 0,
    packageVerified: raw.packageVerified === true,
    tags: [],
  };
  const tags: string[] = [];
  if (item.packageVerified) tags.push("Verified package");
  if (item.sourceBacked) tags.push("Source-backed");
  if (extraTag) tags.push(extraTag);
  if (item.hasSafetyNotes || item.hasPrivacyNotes) tags.push("Safety & privacy notes");
  item.tags = tags;
  return item;
}

function collect(
  items: BriefStoryPayloadItem[] | undefined,
  seen: Set<string>,
  extraTag?: string,
): BriefStoryItem[] {
  const out: BriefStoryItem[] = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const item = toStoryItem(raw, extraTag);
    if (!item) continue;
    const id = item.url.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

/** Lead with an MCP server, skill or agent when one is new; guides and rules read better further down. */
const LEAD_PRIORITY = [
  "mcp",
  "skills",
  "plugins",
  "agents",
  "hooks",
  "commands",
  "tools",
  "statuslines",
];

function pickLead(fresh: BriefStoryItem[]): BriefStoryItem | null {
  if (fresh.length === 0) return null;
  for (const category of LEAD_PRIORITY) {
    const match = fresh.find((item) => item.category === category && item.sourceBacked);
    if (match) return match;
  }
  return fresh[0];
}

export function joinTitles(titles: string[], budget: number): string {
  if (titles.length === 0) return "";
  const shown: string[] = [];
  for (const title of titles) {
    const remaining = titles.length - shown.length - 1;
    const tail = remaining > 0 ? ` + ${remaining} more` : "";
    const next = [...shown, title].join(", ");
    if (shown.length > 0 && (next + tail).length > budget) break;
    shown.push(title);
  }
  const rest = titles.length - shown.length;
  return `${shown.join(", ")}${rest > 0 ? ` + ${rest} more` : ""}`;
}

export function buildBriefStory(payload: BriefStoryPayload | null | undefined): BriefStory {
  const sections = payload?.sections ?? {};
  const seen = new Set<string>();
  const newEntries = collect(sections.newEntries, seen);
  const lead = pickLead(newEntries);
  const fresh = newEntries.filter((item) => item !== lead);
  const picks = [
    ...collect(sections.sourceBacked, seen),
    ...collect(sections.saferInstalls, seen, "Clear install path"),
  ]
    .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
    .slice(0, MAX_PICKS);
  const jobs = collect(sections.jobs, new Set<string>());
  const total = payload?.summary?.totalEntries;
  const ordered = lead ? [lead, ...fresh] : [];
  const headline = ordered.length
    ? `New this week: ${joinTitles(
        ordered.map((item) => item.title),
        64,
      )}`
    : picks.length
      ? `Worth a look this week: ${joinTitles(
          picks.map((item) => item.title),
          56,
        )}`
      : "A quiet week on HeyClaude";
  return {
    lead,
    fresh,
    picks,
    jobs,
    sponsors: parseSponsorSnapshots(payload?.sponsors, payload?.sponsor),
    newCount: newEntries.length,
    totalEntries:
      typeof total === "number" && Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0,
    headline,
  };
}

const NUMBER_WORDS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

function countWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

/** A two-sentence opener written from the model, used when the editor left no note. */
export function briefStoryIntro(story: BriefStory): string {
  const parts: string[] = [];
  if (story.lead) {
    const n = story.newCount;
    const lead = story.lead.title;
    parts.push(
      n === 1
        ? `One new addition this week: ${lead}.`
        : `${countWord(n)} new additions this week, led by ${lead}.`,
    );
  } else {
    parts.push("Nothing new landed in the directory this week.");
  }
  if (story.picks.length) {
    parts.push(
      `Below ${story.lead ? "them" : "that"}: ${story.picks.length} recent ${story.picks.length === 1 ? "pick" : "picks"} with source you can check before you install.`,
    );
  }
  return parts.join(" ");
}
