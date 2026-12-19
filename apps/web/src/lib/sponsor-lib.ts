import { hasAffiliatePath, isAffiliateParam } from "@heyclaude/registry/source-url";
import { SETTLED_PLACEMENT_SQL } from "@/lib/commercial-placement-sql";
import type { D1DatabaseLike } from "@/lib/db";

/** How many sponsors can run at once. Keep equal to the limit in migration 0017. */
export const SPONSOR_SPOTS = 4;

/** The most directory entries one booking may link. */
export const SPONSOR_ENTRY_LIMIT = 12;

export type SponsorRow = {
  target_key: string;
  campaign_slug: string | null;
  sponsor_name: string | null;
  sponsor_description: string | null;
  sponsor_url: string | null;
  sponsor_entries: string | null;
  sponsor_logo: string | null;
  starts_at: string | null;
  expires_at: string | null;
};

/**
 * The sponsor creative as it renders on every surface (the band above the footer, a
 * Weekly Brief issue, a linked entry's own page). A brief issue stores this
 * snapshot with its payload so its archive keeps the sponsors that ran.
 */
export type SponsorCreative = {
  /** The booking key: `sponsor:<slug>`, or `<category>:<slug>` for a booking made for one entry. */
  target: string;
  /** The sponsor's own directory entries, as `category:slug`. May be empty. */
  entries: string[];
  campaign: string;
  name: string;
  description: string;
  href: string;
  /**
   * A wordmark served from /sponsors/: one colour on a transparent ground, since
   * the site draws it in the page's ink. Without one the name is set in type.
   */
  logo?: string;
};

export type ActiveSponsor = SponsorCreative & {
  expiresAt: string;
};

/** Surfaces that may show a booking; sent as the `placement` value of the sponsorship events. */
/**
 * Where a placement was seen: the footer band, the line or card near a page's
 * header, a pinned listing card, an entry page, or a Weekly Brief issue.
 */
export type SponsorPlacement = "footer" | "page" | "listing" | "brief" | "entry";

/** Pinned listings on one category page, across all sponsors: one row of cards. */
export const SPONSOR_PINNED_LIMIT = 3;

/**
 * The public offer, in US dollars a month. The founding rate is quoted while
 * fewer than `foundingSpots` spots are taken; set that to 0 to end it. A
 * founding sponsor keeps that rate for `foundingMonths`, and every booking
 * runs at least `minimumMonths`.
 */
export const SPONSOR_OFFER = {
  monthly: 349,
  foundingMonthly: 199,
  foundingSpots: 3,
  foundingMonths: 6,
  minimumMonths: 3,
} as const;

export type SponsorResponse = {
  serverTime: number;
  sponsors: ActiveSponsor[];
};

export const SPONSOR_QUERY = `
  SELECT target_key, campaign_slug, sponsor_name, sponsor_description, sponsor_url,
    sponsor_entries, sponsor_logo, starts_at, expires_at
  FROM commercial_placements AS placement
  WHERE target_kind = 'entry'
    AND ${SETTLED_PLACEMENT_SQL}
    AND tier = 'sponsored'
    AND disclosure = 'sponsored'
    AND julianday(starts_at) <= julianday(?1)
    AND julianday(expires_at) > julianday(?1)
  ORDER BY julianday(starts_at), id
  LIMIT ${SPONSOR_SPOTS}`;

const KEY_PATTERN = /^[a-z][a-z0-9]*:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAMPAIGN_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOGO_PATTERN = /^\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:svg|png|webp)$/;

function isEntryKey(key: string): boolean {
  return KEY_PATTERN.test(key) && !key.startsWith("sponsor:");
}

function validCreativeText(campaign: string, name: string, description: string): boolean {
  return (
    CAMPAIGN_PATTERN.test(campaign) &&
    campaign.length <= 80 &&
    Boolean(name) &&
    name.length <= 100 &&
    Boolean(description) &&
    description.length <= 240
  );
}

function sponsorDestination(value: unknown): URL | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    // Archived placements contain our own UTM attribution. Referral codes
    // must not reach either a live placement or a saved newsletter placement.
    if (hasAffiliatePath(url)) return null;
    for (const key of url.searchParams.keys()) {
      const name = key.trim().toLowerCase();
      if (name.startsWith("utm_")) continue;
      if (isAffiliateParam(name) || /^(aff_?id|ref_?code|referrer|referral_?id)$/.test(name)) {
        return null;
      }
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * The entries a booking links: its own key when it was made for one entry,
 * then the listed ones. Null when the list is malformed, so a bad booking
 * shows nowhere instead of showing with the wrong entries.
 */
function linkedEntries(target: string, listed: unknown): string[] | null {
  const entries = isEntryKey(target) ? [target] : [];
  if (listed === null || listed === undefined || listed === "") return entries;
  let values: unknown = listed;
  if (typeof listed === "string") {
    try {
      values = JSON.parse(listed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(values)) return null;
  for (const value of values) {
    if (typeof value !== "string" || !isEntryKey(value)) return null;
    if (!entries.includes(value)) entries.push(value);
  }
  return entries.length <= SPONSOR_ENTRY_LIMIT ? entries : null;
}

function sponsorLogo(value: unknown): string | undefined | null {
  if (value === null || value === undefined || value === "") return undefined;
  return typeof value === "string" && LOGO_PATTERN.test(value) ? value : null;
}

function selectSponsor(row: SponsorRow, now: number): ActiveSponsor | null {
  const campaign = row.campaign_slug ?? "";
  const name = row.sponsor_name?.trim() ?? "";
  const description = row.sponsor_description?.trim() ?? "";
  const startsAt = Date.parse(row.starts_at ?? "");
  const expiresAt = Date.parse(row.expires_at ?? "");
  const href = sponsorDestination(row.sponsor_url);
  const entries = KEY_PATTERN.test(row.target_key)
    ? linkedEntries(row.target_key, row.sponsor_entries)
    : null;
  const logo = sponsorLogo(row.sponsor_logo);

  if (
    !entries ||
    logo === null ||
    !validCreativeText(campaign, name, description) ||
    !href ||
    !Number.isFinite(startsAt) ||
    !Number.isFinite(expiresAt) ||
    startsAt > now ||
    expiresAt <= now
  ) {
    return null;
  }

  href.searchParams.set("utm_source", "heyclaude");
  href.searchParams.set("utm_medium", "sponsorship");
  href.searchParams.set("utm_campaign", campaign);
  return {
    target: row.target_key,
    entries,
    campaign,
    name,
    description,
    href: href.href,
    ...(logo ? { logo } : {}),
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

/** The valid bookings among `rows`, in booking order, never more than the number of spots. */
export function selectSponsors(rows: SponsorRow[], now: number): ActiveSponsor[] {
  const sponsors: ActiveSponsor[] = [];
  for (const row of rows) {
    const sponsor = selectSponsor(row, now);
    if (sponsor) sponsors.push(sponsor);
    if (sponsors.length === SPONSOR_SPOTS) break;
  }
  return sponsors;
}

/** The settled bookings whose window covers `at`; empty when no spot is taken. */
export async function loadSponsors(db: D1DatabaseLike, at: Date): Promise<ActiveSponsor[]> {
  try {
    const { results } = await db.prepare(SPONSOR_QUERY).bind(at.toISOString()).all<SponsorRow>();
    return selectSponsors(results ?? [], at.getTime());
  } catch (error) {
    // A deploy can reach a database that migration 0017 has not reached yet.
    // No booking of this form can exist there, so the answer is "none".
    if (/no such column: sponsor_(entries|logo)/.test(String(error))) return [];
    throw error;
  }
}

/** The sponsor, if any, that links `category:slug` as one of its own entries. */
export function sponsorOfEntry<T extends SponsorCreative>(
  sponsors: readonly T[],
  category: string,
  slug: string,
): T | null {
  const key = `${category}:${slug}`;
  return sponsors.find((sponsor) => sponsor.entries.includes(key)) ?? null;
}

/**
 * The sponsors' own entries in one category as `category/slug` refs, at most
 * `limit`. Sponsors take turns in booking order, so one with many listings
 * cannot fill the row before another gets its first.
 */
export function sponsorEntryRefs(
  sponsors: readonly SponsorCreative[],
  category: string,
  limit = SPONSOR_PINNED_LIMIT,
): Array<{ ref: string; campaign: string }> {
  const prefix = `${category}:`;
  const queues = sponsors.map((sponsor) => ({
    campaign: sponsor.campaign,
    slugs: sponsor.entries
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length)),
  }));
  const picked: Array<{ ref: string; campaign: string }> = [];
  const seen = new Set<string>();
  for (let round = 0; picked.length < limit; round += 1) {
    let any = false;
    for (const queue of queues) {
      const slug = queue.slugs[round];
      if (slug === undefined) continue;
      any = true;
      const ref = `${category}/${slug}`;
      if (seen.has(ref) || picked.length >= limit) continue;
      seen.add(ref);
      picked.push({ ref, campaign: queue.campaign });
    }
    if (!any) break;
  }
  return picked;
}

/** The creative fields of the selected bookings, as stored with a Weekly Brief issue. */
export function sponsorSnapshots(sponsors: readonly ActiveSponsor[]): SponsorCreative[] {
  return sponsors.map(({ target, entries, campaign, name, description, href, logo }) => ({
    target,
    entries,
    campaign,
    name,
    description,
    href,
    ...(logo ? { logo } : {}),
  }));
}

/**
 * Read a stored snapshot back. The booking window is not checked here: an
 * issue keeps the sponsor that ran in it after the booking expires.
 */
export function parseSponsorSnapshot(value: unknown): SponsorCreative | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  const target = text(raw.target);
  const campaign = text(raw.campaign);
  const name = text(raw.name);
  const description = text(raw.description);
  const href = sponsorDestination(raw.href);
  const entries = KEY_PATTERN.test(target) ? linkedEntries(target, raw.entries) : null;
  const logo = sponsorLogo(raw.logo);
  if (!entries || logo === null || !validCreativeText(campaign, name, description) || !href) {
    return null;
  }
  return {
    target,
    entries,
    campaign,
    name,
    description,
    href: href.href,
    ...(logo ? { logo } : {}),
  };
}

/**
 * Read the sponsors stored with an issue. Issues approved before several
 * sponsors could run stored one snapshot under `sponsor`.
 */
export function parseSponsorSnapshots(many: unknown, one?: unknown): SponsorCreative[] {
  const stored = Array.isArray(many) ? many : one ? [one] : [];
  const sponsors: SponsorCreative[] = [];
  for (const value of stored.slice(0, SPONSOR_SPOTS)) {
    const sponsor = parseSponsorSnapshot(value);
    if (sponsor) sponsors.push(sponsor);
  }
  return sponsors;
}
