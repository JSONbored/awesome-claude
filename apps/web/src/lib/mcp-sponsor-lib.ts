import { SETTLED_PLACEMENT_SQL } from "@/lib/commercial-placement-sql";

export type McpSponsorRow = {
  target_key: string;
  campaign_slug: string | null;
  sponsor_name: string | null;
  sponsor_description: string | null;
  sponsor_url: string | null;
  starts_at: string | null;
  expires_at: string | null;
};

export type McpSponsor = {
  campaign: string;
  name: string;
  description: string;
  href: string;
  expiresAt: string;
};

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

export function selectMcpSponsor(rows: McpSponsorRow[], now: number): McpSponsor | null {
  if (rows.length !== 1) return null;
  const row = rows[0];
  const campaign = row.campaign_slug ?? "";
  const name = row.sponsor_name?.trim() ?? "";
  const description = row.sponsor_description?.trim() ?? "";
  const url = row.sponsor_url;
  const startsAt = Date.parse(row.starts_at ?? "");
  const expiresAt = Date.parse(row.expires_at ?? "");

  if (
    !/^mcp:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.target_key) ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(campaign) ||
    campaign.length > 80 ||
    !name ||
    name.length > 100 ||
    !description ||
    description.length > 240 ||
    !url ||
    !Number.isFinite(startsAt) ||
    !Number.isFinite(expiresAt) ||
    startsAt > now ||
    expiresAt <= now
  ) {
    return null;
  }

  try {
    const href = new URL(url);
    if (href.protocol !== "https:" || href.username || href.password) return null;
    href.searchParams.set("utm_source", "heyclaude");
    href.searchParams.set("utm_medium", "sponsorship");
    href.searchParams.set("utm_campaign", campaign);
    return {
      campaign,
      name,
      description,
      href: href.href,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  } catch {
    return null;
  }
}
