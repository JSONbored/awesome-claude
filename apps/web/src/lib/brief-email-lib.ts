/**
 * Pure weekly-brief email renderers.
 *
 * Turns a persisted Weekly Brief payload into newsletter HTML and text for the
 * maintainer review preview (with an approve button) and the audience send.
 * The story itself (lead pick, what else is new, recent picks, headline) comes
 * from `brief-story-lib.ts`, which the public archive page also renders, so the
 * email and /brief/$number agree. Nothing here touches the network: the same
 * payload always yields byte-identical output.
 *
 * Email clients ignore stylesheets and most layout CSS, so everything is
 * table-based and inline-styled, in the site's paper, ink and citron palette.
 */

import {
  briefStoryIntro,
  buildBriefStory,
  joinTitles,
  storyCategoryLabel,
  type BriefStory,
  type BriefStoryItem,
  type BriefStoryPayload,
} from "@/lib/brief-story-lib";
import type { SponsorCreative } from "@/lib/sponsor-lib";

export type BriefPayload = BriefStoryPayload & {
  title?: string;
  period?: { through?: string };
  summary?: BriefStoryPayload["summary"] & {
    newEntryCount?: number;
    sourceBackedCount?: number;
    saferInstallCount?: number;
  };
  theme?: string;
  note?: string;
};

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** New entries after the lead that render as full cards; the rest collapse to compact rows. */
export const FRESH_CARDS = 3;

const INK = "#171614";
const INK_MUTED = "#57534e";
const INK_SUBTLE = "#78736a";
const PAPER = "#f7f5ef";
const CARD = "#ffffff";
const RULE = "#e7e3d8";
const CITRON = "#d4ff3a";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const DISPLAY = "'Space Grotesk','Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function absolute(url: string, siteUrl: string): string {
  if (!url) return siteUrl;
  return url.startsWith("http") ? url : `${siteUrl}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function categoryLabel(category?: string): string {
  return storyCategoryLabel(String(category ?? ""));
}

export function shortDate(iso?: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  return month && day >= 1 && day <= 31 ? `${month} ${day}` : "";
}

export function truncate(text: string, limit = 160): string {
  const trimmed = text.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit).replace(/\s+\S*$/, "")}…`;
}

type Linker = (href: string) => string;

function makeLinker(siteUrl: string, campaign: string | null): Linker {
  return (href: string) => {
    const resolved = absolute(href, siteUrl);
    if (!campaign) return resolved;
    const url = URL.parse(resolved);
    const site = URL.parse(siteUrl);
    if (!url || !site || url.origin !== site.origin) return resolved;
    url.searchParams.set("utm_source", "newsletter");
    url.searchParams.set("utm_medium", "email");
    url.searchParams.set("utm_campaign", campaign);
    return url.href;
  };
}

function kicker(label: string, color = INK_SUBTLE): string {
  return `<div style="font-family:${MONO};font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:${color};font-weight:700;">${escapeHtml(label)}</div>`;
}

function pills(tags: string[]): string {
  if (tags.length === 0) return "";
  return `<div style="margin-top:12px;">${tags
    .map(
      (tag) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 9px;border-radius:999px;background:#f0ede4;font-size:11px;color:${INK_MUTED};">${escapeHtml(tag)}</span>`,
    )
    .join("")}</div>`;
}

function itemMeta(item: BriefStoryItem): string {
  return [categoryLabel(item.category), item.dateAdded ? `added ${shortDate(item.dateAdded)}` : ""]
    .filter(Boolean)
    .join(" · ");
}

export function leadHtml(item: BriefStoryItem, link: Linker): string {
  const source = item.sourceUrl
    ? `<a href="${escapeHtml(item.sourceUrl)}" style="margin-left:14px;font-size:13px;color:${INK_MUTED};text-decoration:underline;">View source ↗</a>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;border:1px solid ${INK};border-radius:14px;background:${CARD};border-collapse:separate;overflow:hidden;">
    <tr><td style="height:6px;line-height:6px;font-size:0;background:${CITRON};border-radius:14px 14px 0 0;">&nbsp;</td></tr>
    <tr><td style="padding:20px 22px 22px;">
      ${kicker(`Pick of the week · ${itemMeta(item)}`)}
      <a href="${escapeHtml(link(item.url))}" style="display:block;margin:8px 0 0;font-family:${DISPLAY};font-size:22px;font-weight:700;line-height:1.25;color:${INK};text-decoration:none;">${escapeHtml(item.title)}</a>
      ${item.description ? `<p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#44403a;">${escapeHtml(truncate(item.description, 280))}</p>` : ""}
      ${pills(item.tags)}
      <div style="margin-top:16px;">
        <a href="${escapeHtml(link(item.url))}" style="display:inline-block;background:${INK};color:${CITRON};text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:8px;">Open on HeyClaude →</a>${source}
      </div>
    </td></tr>
  </table>`;
}

export function freshHtml(item: BriefStoryItem, link: Linker): string {
  const source = item.sourceUrl
    ? ` · <a href="${escapeHtml(item.sourceUrl)}" style="color:${INK_SUBTLE};text-decoration:underline;">source ↗</a>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;border:1px solid ${RULE};border-radius:12px;background:${CARD};border-collapse:separate;">
    <tr><td style="padding:16px 18px;">
      ${kicker(itemMeta(item))}
      <a href="${escapeHtml(link(item.url))}" style="display:block;margin:5px 0 0;font-family:${DISPLAY};font-size:17px;font-weight:700;line-height:1.3;color:${INK};text-decoration:none;">${escapeHtml(item.title)}</a>
      ${item.description ? `<p style="margin:6px 0 0;font-size:14px;line-height:1.55;color:${INK_MUTED};">${escapeHtml(truncate(item.description, 170))}</p>` : ""}
      <div style="margin-top:8px;font-size:12px;color:${INK_SUBTLE};">${escapeHtml(item.tags.join(" · "))}${source}</div>
    </td></tr>
  </table>`;
}

export function pickRowHtml(item: BriefStoryItem, index: number, link: Linker): string {
  const number = String(index + 1).padStart(2, "0");
  const desc = item.description ? ` — ${escapeHtml(truncate(item.description, 110))}` : "";
  return `<tr>
      <td valign="top" style="width:34px;padding:13px 0 13px 18px;font-family:${MONO};font-size:12px;font-weight:700;color:${INK_SUBTLE};">${number}</td>
      <td valign="top" style="padding:12px 18px 12px 6px;border-bottom:1px solid #f0ede4;">
        <a href="${escapeHtml(link(item.url))}" style="font-size:15px;font-weight:700;color:${INK};text-decoration:none;">${escapeHtml(item.title)}</a>
        <div style="margin-top:3px;font-size:13px;line-height:1.5;color:${INK_MUTED};"><span style="font-family:${MONO};font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:${INK_SUBTLE};">${escapeHtml(categoryLabel(item.category))}</span>${desc}</div>
      </td>
    </tr>`;
}

// Invisible filler after the preheader so inbox previews stop at it instead of
// pulling in the header and first headline.
const PREHEADER_PAD = "&#847;&zwnj;&nbsp;".repeat(40);

/**
 * The inbox preview line: the editor's note when there is one, else a short
 * summary written for the preview (pick of the week, what else is new, picks
 * and roles), never the intro cut off mid-sentence.
 */
export function briefPreheader(story: BriefStory, note = "", intro = ""): string {
  const trimmedNote = note.trim();
  if (trimmedNote) return truncate(trimmedNote, 110);
  if (!story.lead) return truncate(intro, 110);
  const parts = [`Pick of the week: ${story.lead.title}`];
  const moreNew = story.newCount - 1;
  if (moreNew > 0) parts.push(`${moreNew} more new`);
  if (story.picks.length) parts.push(`${story.picks.length} picks to check`);
  if (story.jobs.length) parts.push(`${story.jobs.length} open roles`);
  return truncate(parts.join(" · "), 110);
}

/** One quiet, labelled block per sponsor of the issue; the link carries rel="sponsored". */
export function sponsorHtml(sponsor: SponsorCreative): string {
  const href = escapeHtml(sponsor.href);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border:1px solid ${RULE};border-radius:12px;background:${CARD};border-collapse:separate;">
    <tr><td style="padding:14px 18px;">
      ${kicker("Sponsored")}
      <a href="${href}" rel="sponsored" style="display:block;margin:5px 0 0;font-size:15px;font-weight:700;color:${INK};text-decoration:none;">${escapeHtml(sponsor.name)}</a>
      <p style="margin:4px 0 0;font-size:13px;line-height:1.55;color:${INK_MUTED};">${escapeHtml(sponsor.description)}</p>
      <a href="${href}" rel="sponsored" style="display:inline-block;margin-top:8px;font-size:13px;color:${INK_MUTED};text-decoration:underline;">Visit sponsor ↗</a>
    </td></tr>
  </table>`;
}

export function sponsorText(sponsor: SponsorCreative): string[] {
  return ["", "SPONSORED", sponsor.name, `    ${sponsor.description}`, `    ${sponsor.href}`];
}

function sectionHeading(label: string, intro: string): string {
  return `<div style="margin:30px 0 12px;">
      <div style="font-family:${DISPLAY};font-size:18px;font-weight:700;color:${INK};">${escapeHtml(label)}</div>
      <div style="font-size:13px;color:${INK_SUBTLE};margin-top:3px;">${escapeHtml(intro)}</div>
    </div>`;
}

function statCell(value: string, label: string): string {
  return `<td valign="top" style="padding:12px 14px;border-right:1px solid ${RULE};">
      <div style="font-family:${DISPLAY};font-size:22px;font-weight:700;color:${INK};line-height:1;">${escapeHtml(value)}</div>
      <div style="margin-top:5px;font-size:11px;color:${INK_SUBTLE};">${escapeHtml(label)}</div>
    </td>`;
}

export function statsHtml(story: BriefStory): string {
  const cells = [
    statCell(String(story.newCount), "new this week"),
    statCell(String(story.picks.length), story.picks.length === 1 ? "recent pick" : "recent picks"),
  ];
  if (story.totalEntries > 0) {
    cells.push(statCell(story.totalEntries.toLocaleString("en-US"), "in the directory"));
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0 8px;border:1px solid ${RULE};border-radius:10px;background:${CARD};border-collapse:separate;"><tr>${cells.join("")}</tr></table>`;
}

function issueNumberLabel(number?: number): string {
  return Number.isInteger(number) && (number as number) > 0 ? `No. ${number}` : "";
}

export function briefSubject(story: BriefStory, number?: number, review = false): string {
  const ordered = story.lead ? [story.lead, ...story.fresh] : story.picks;
  const titles = joinTitles(
    ordered.map((item) => item.title),
    46,
  );
  const issue =
    Number.isInteger(number) && (number as number) > 0
      ? `HeyClaude Brief #${number}`
      : "HeyClaude Weekly Brief";
  const lead = titles ? `${titles} — ${issue}` : `${issue}: a quiet week`;
  return review ? `[Review] ${lead}` : lead;
}

export function buildBriefEmail(options: {
  brief: BriefPayload;
  siteUrl: string;
  dateLabel: string;
  approveUrl?: string;
  number?: number;
}): { subject: string; html: string; text: string } {
  const { brief, siteUrl, dateLabel, approveUrl, number } = options;
  const story = buildBriefStory(brief);
  const review = Boolean(approveUrl);
  const campaign = review
    ? null
    : /^\d{4}-\d{2}-\d{2}$/.test(dateLabel)
      ? `weekly-brief-${dateLabel}`
      : "weekly-brief";
  const link = makeLinker(siteUrl, campaign);
  const dateNice = shortDate(dateLabel) || dateLabel;
  const issueLabel = [issueNumberLabel(number), dateNice].filter(Boolean).join(" · ");
  const subject = briefSubject(story, number, review);
  const note = String(brief.note ?? "").trim();
  const intro = briefStoryIntro(story);
  const readOnline =
    Number.isInteger(number) && (number as number) > 0 ? link(`/brief/${number}`) : "";
  const unsubscribeUrl = review ? "" : "{{{RESEND_UNSUBSCRIBE_URL}}}";

  const noteBlock = note
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 0;border-left:3px solid ${INK};background:#faf8f2;">
        <tr><td style="padding:14px 18px;">
          ${kicker("From the editor")}
          <div style="margin-top:6px;font-size:15px;line-height:1.6;color:#44403a;white-space:pre-wrap;">${escapeHtml(note)}</div>
        </td></tr>
      </table>`
    : "";

  const approveBlock = approveUrl
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 6px;background:#f0ede4;border:1px solid #e3dfd3;border-radius:12px;border-collapse:separate;">
        <tr><td style="padding:18px;">
          <div style="font-size:13px;color:#6b675f;margin-bottom:12px;">Draft for review. Nothing is sent to subscribers until you approve.</div>
          <a href="${escapeHtml(approveUrl)}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:8px;">Approve &amp; schedule send →</a>
        </td></tr>
      </table>`
    : "";

  const leadBlock = story.lead ? leadHtml(story.lead, link) : "";
  const sponsorBlock = story.sponsors.map(sponsorHtml).join("");
  const freshCards = story.fresh.slice(0, FRESH_CARDS);
  const freshRows = story.fresh.slice(FRESH_CARDS);
  const freshBlock = story.fresh.length
    ? sectionHeading("Also new this week", "Fresh in the directory, each with its source linked.") +
      freshCards.map((item) => freshHtml(item, link)).join("") +
      (freshRows.length
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${RULE};border-radius:12px;background:${CARD};border-collapse:separate;">${freshRows
            .map((item, index) => pickRowHtml(item, FRESH_CARDS + index, link))
            .join("")}</table>`
        : "")
    : "";
  const picksBlock = story.picks.length
    ? sectionHeading(
        "Worth a second look",
        "Recent additions with upstream source or docs you can check before installing.",
      ) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${RULE};border-radius:12px;background:${CARD};border-collapse:separate;">${story.picks
        .map((item, index) => pickRowHtml(item, index, link))
        .join("")}</table>`
    : "";
  const jobsBlock = story.jobs.length
    ? sectionHeading("Hiring", "Claude and agent roles open when this issue was drafted.") +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${RULE};border-radius:12px;background:${CARD};border-collapse:separate;">${story.jobs
        .map((item, index) => pickRowHtml(item, index, link))
        .join("")}</table>`
    : "";
  const emptyBlock =
    !leadBlock && !picksBlock && !jobsBlock
      ? `<p style="margin:24px 0 0;font-size:15px;color:${INK_MUTED};">No notable activity this week.</p>`
      : "";

  const ctaLink = (href: string, label: string) =>
    `<a href="${escapeHtml(link(href))}" style="display:inline-block;margin:4px 14px 4px 0;font-size:14px;font-weight:700;color:${INK};text-decoration:underline;">${escapeHtml(label)}</a>`;
  const ctaBlock = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:32px 0 0;background:#efece3;border-radius:12px;border-collapse:separate;">
      <tr><td style="padding:18px 20px;">
        ${kicker("Keep going")}
        <div style="margin-top:8px;">${ctaLink("/browse", "Browse the directory")}${ctaLink("/submit", "Submit a resource")}${ctaLink("/jobs", "Claude jobs")}</div>
      </td></tr>
    </table>`;

  const preheader = briefPreheader(story, note, intro);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background:${PAPER};font-family:${SANS};color:${INK};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAPER};">${escapeHtml(preheader)}${PREHEADER_PAD}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:20px 12px 32px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
        <tr><td style="background:${INK};border-radius:14px 14px 0 0;padding:16px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="font-family:${DISPLAY};font-size:16px;font-weight:700;color:${CITRON};">HeyClaude <span style="color:#a39e93;font-weight:500;">/ Weekly Brief</span></td>
            <td align="right" style="font-family:${MONO};font-size:12px;color:#d6d3c9;">${escapeHtml(issueLabel)}${readOnline ? ` &middot; <a href="${escapeHtml(readOnline)}" style="color:#d6d3c9;text-decoration:underline;">Read online</a>` : ""}</td>
          </tr></table>
        </td></tr>
        <tr><td style="background:${PAPER};padding:24px 4px 0;">
          ${kicker("This week")}
          <h1 style="margin:8px 0 0;font-family:${DISPLAY};font-size:26px;line-height:1.2;color:${INK};">${escapeHtml(story.headline)}</h1>
          <p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#44403a;">${escapeHtml(intro)}</p>
          ${noteBlock}
          ${statsHtml(story)}
          ${approveBlock}
          ${leadBlock}
          ${sponsorBlock}
          ${freshBlock}
          ${picksBlock}
          ${jobsBlock}
          ${emptyBlock}
          ${ctaBlock}
          <p style="margin:26px 0 0;font-size:12px;line-height:1.6;color:${INK_SUBTLE};">Every entry links its source and discloses its safety and privacy notes on <a href="${escapeHtml(link("/"))}" style="color:${INK_MUTED};">heyclau.de</a>. Directory picks are editorial: no one pays to be included.${story.sponsors.length > 1 ? " Blocks marked Sponsored are paid placements." : story.sponsors.length ? " The block marked Sponsored is a paid placement." : ""}${readOnline ? ` <a href="${escapeHtml(readOnline)}" style="color:${INK_MUTED};">Read this issue online</a>.` : ""}</p>
          <p style="margin:8px 0 0;font-size:12px;color:${INK_SUBTLE};">Forwarded this? <a href="${escapeHtml(link("/brief"))}" style="color:${INK_MUTED};">Get the Weekly Brief free</a>, one email every Sunday.</p>
          ${unsubscribeUrl ? `<p style="margin:8px 0 0;font-size:12px;color:${INK_SUBTLE};">You get this because you subscribed at heyclau.de. One email a week. <a href="${unsubscribeUrl}" style="color:${INK_MUTED};">Unsubscribe</a></p>` : ""}
        </td></tr>
      </table>
    </td></tr></table>
  </body></html>`;

  const textItem = (item: BriefStoryItem, prefix: string) =>
    `${prefix}${item.title} [${categoryLabel(item.category)}]` +
    (item.description ? `\n    ${truncate(item.description, 140)}` : "") +
    `\n    ${link(item.url)}` +
    (item.sourceUrl ? `\n    Source: ${item.sourceUrl}` : "");
  const lines: string[] = [
    `HeyClaude Weekly Brief${issueLabel ? ` · ${issueLabel}` : ""}`,
    "",
    story.headline,
    "",
    intro,
  ];
  if (note) lines.push("", "From the editor:", note);
  if (approveUrl) lines.push("", `Approve & schedule: ${approveUrl}`);
  if (story.lead) lines.push("", "PICK OF THE WEEK", textItem(story.lead, ""));
  for (const sponsor of story.sponsors) lines.push(...sponsorText(sponsor));
  if (story.fresh.length) {
    lines.push("", "ALSO NEW THIS WEEK", ...story.fresh.map((item) => textItem(item, "• ")));
  }
  if (story.picks.length) {
    lines.push(
      "",
      "WORTH A SECOND LOOK",
      ...story.picks.map((item, index) =>
        textItem(item, `${String(index + 1).padStart(2, "0")}. `),
      ),
    );
  }
  if (story.jobs.length) {
    lines.push("", "HIRING", ...story.jobs.map((item) => textItem(item, "• ")));
  }
  if (!story.lead && !story.picks.length && !story.jobs.length) {
    lines.push("", "No notable activity this week.");
  }
  lines.push(
    "",
    `Browse the directory: ${link("/browse")}`,
    `Submit a resource: ${link("/submit")}`,
    `Claude jobs: ${link("/jobs")}`,
  );
  if (readOnline) lines.push(`Read this issue online: ${readOnline}`);
  lines.push("", `Forwarded this? Get the Weekly Brief free: ${link("/brief")}`);
  if (unsubscribeUrl) lines.push("", `Unsubscribe: ${unsubscribeUrl}`);
  const text = `${lines.join("\n")}\n`;

  return { subject, html, text };
}
