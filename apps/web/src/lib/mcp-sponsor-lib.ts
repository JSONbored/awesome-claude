import { hasAffiliatePath, isAffiliateParam } from "@heyclaude/registry/source-url";
import { SETTLED_PLACEMENT_SQL } from "@/lib/commercial-placement-sql";
import type { D1DatabaseLike } from "@/lib/db";

export type McpSponsorRow = {
  target_key: string;
  campaign_slug: string | null;
  sponsor_name: string | null;
  sponsor_description: string | null;
  sponsor_url: string | null;
  starts_at: string | null;
  expires_at: string | null;
};

/**
 * The sponsor creative as it renders on every surface (the /mcp card, a Weekly
 * Brief issue, the sponsored entry's own page). A brief issue stores this
 * snapshot with its payload so its archive keeps the sponsor that ran.
 */
export type SponsorCreative = {
  /** The booked entry, e.g. `mcp:<slug>`. */
  target: string;
  campaign: string;
  name: string;
  description: string;
  href: string;
};

export type McpSponsor = SponsorCreative & {
  expiresAt: string;
};

/** Surfaces that may show a booking; sent as the `placement` value of the sponsorship events. */
export type SponsorPlacement = "mcp" | "brief" | "entry";

export type McpSponsorResponse = {
  serverTime: number;
  sponsor: McpSponsor | null;
};

export const MCP_SPONSOR_QUERY = `
  SELECT target_key, campaign_slug, sponsor_name, sponsor_description, sponsor_url, starts_at, expires_at
  FROM commercial_placements AS placement
  WHERE target_kind = 'entry'
    AND target_key LIKE 'mcp:%'
    AND ${SETTLED_PLACEMENT_SQL}
    AND tier = 'sponsored'
    AND disclosure = 'sponsored'
    AND julianday(starts_at) <= julianday(?1)
    AND julianday(expires_at) > julianday(?1)
  LIMIT 2`;

const TARGET_PATTERN = /^mcp:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAMPAIGN_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
    // must not reach either a live card or a saved newsletter placement.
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

export function selectMcpSponsor(rows: McpSponsorRow[], now: number): McpSponsor | null {
  if (rows.length !== 1) return null;
  const row = rows[0];
  const campaign = row.campaign_slug ?? "";
  const name = row.sponsor_name?.trim() ?? "";
  const description = row.sponsor_description?.trim() ?? "";
  const startsAt = Date.parse(row.starts_at ?? "");
  const expiresAt = Date.parse(row.expires_at ?? "");
  const href = sponsorDestination(row.sponsor_url);

  if (
    !TARGET_PATTERN.test(row.target_key) ||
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
    campaign,
    name,
    description,
    href: href.href,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

/** The settled booking whose window covers `at`, or null when the slot is empty. */
export async function loadMcpSponsor(db: D1DatabaseLike, at: Date): Promise<McpSponsor | null> {
  const { results } = await db
    .prepare(MCP_SPONSOR_QUERY)
    .bind(at.toISOString())
    .all<McpSponsorRow>();
  return selectMcpSponsor(results ?? [], at.getTime());
}

/** The creative fields of a selected booking, as stored with a Weekly Brief issue. */
export function sponsorSnapshot(sponsor: McpSponsor | null): SponsorCreative | null {
  if (!sponsor) return null;
  const { target, campaign, name, description, href } = sponsor;
  return { target, campaign, name, description, href };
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
  if (!TARGET_PATTERN.test(target) || !validCreativeText(campaign, name, description) || !href) {
    return null;
  }
  return { target, campaign, name, description, href: href.href };
}
