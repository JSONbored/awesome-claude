import {
  hasAffiliatePath,
  isAffiliateParam,
} from "@heyclaude/registry/source-url";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ENTRY = /^([a-z][a-z0-9]*):([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const LOGO = /^\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:svg|png|webp)$/;
const MAX_ENTRIES = 12;

function utc(value, field) {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(time) || !/(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    throw new Error(`${field} must be a timestamp with a time zone.`);
  }
  return new Date(time).toISOString();
}

function text(value, field, max) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (
    !trimmed ||
    trimmed.length > max ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new Error(`${field} must be 1 to ${max} characters on one line.`);
  }
  return trimmed;
}

const quote = (value) =>
  value === null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;

/**
 * Check one sponsor booking and return the statement that records it. The
 * rules match what the site accepts (apps/web/src/lib/sponsor-lib.ts), so a
 * booking that passes here is one the site will show.
 *
 * `hasEntry(category, slug)` and `hasLogo(path)` answer from the repository.
 */
export function sponsorBookingSql(booking, { hasEntry, hasLogo }) {
  const sponsor = text(booking.sponsor, "sponsor", 60);
  const campaign = text(booking.campaign, "campaign", 80);
  if (!SLUG.test(sponsor) || !SLUG.test(campaign)) {
    throw new Error("sponsor and campaign must be lowercase slugs.");
  }
  const name = text(booking.name, "name", 100);
  const description = text(booking.description, "description", 240);

  let url;
  try {
    url = new URL(booking.url);
  } catch {
    throw new Error("url must be an HTTPS link.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("url must be an HTTPS link without credentials.");
  }
  const referral = [...url.searchParams.keys()].some((key) => {
    const param = key.trim().toLowerCase();
    return (
      !param.startsWith("utm_") &&
      (isAffiliateParam(param) ||
        /^(aff_?id|ref_?code|referrer|referral_?id)$/.test(param))
    );
  });
  if (referral || hasAffiliatePath(url)) {
    throw new Error("url must be a direct link, not a referral link.");
  }

  const entries = booking.entries ?? [];
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw new Error(`entries must be a list of at most ${MAX_ENTRIES}.`);
  }
  for (const entry of entries) {
    const [, category, slug] =
      (typeof entry === "string" && ENTRY.exec(entry)) || [];
    if (!category || category === "sponsor" || !hasEntry(category, slug)) {
      throw new Error(`entries: ${entry} is not a published entry.`);
    }
  }
  if (new Set(entries).size !== entries.length) {
    throw new Error("entries must not repeat.");
  }

  const logo = booking.logo ?? null;
  if (logo !== null && (!LOGO.test(logo) || !hasLogo(logo))) {
    throw new Error(
      "logo must be a file committed under apps/web/public/sponsors/.",
    );
  }

  const startsAt = utc(booking.startsAt, "startsAt");
  const expiresAt = utc(booking.expiresAt, "expiresAt");
  if (startsAt >= expiresAt) {
    throw new Error("expiresAt must be after startsAt.");
  }
  const provider = text(booking.provider, "provider", 60);
  const receipt = text(booking.receipt, "receipt", 200);

  const values = [
    "entry",
    `sponsor:${sponsor}`,
    "sponsored",
    "active",
    "sponsored",
    startsAt,
    expiresAt,
    campaign,
    name,
    description,
    url.href,
    entries.length ? JSON.stringify(entries) : null,
    logo,
    provider,
    receipt,
  ];
  return `INSERT INTO commercial_placements
  (target_kind, target_key, tier, status, disclosure, starts_at, expires_at,
   campaign_slug, sponsor_name, sponsor_description, sponsor_url,
   sponsor_entries, sponsor_logo, checkout_provider, checkout_ref)
VALUES (${values.map(quote).join(", ")});`;
}
