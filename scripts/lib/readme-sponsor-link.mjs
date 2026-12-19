import {
  hasAffiliatePath,
  isAffiliateParam,
} from "@heyclaude/registry/source-url";

import { readmeSponsorExpired, readmeSponsorList } from "./readme-sponsor.mjs";

const CAMPAIGN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ENTRY = /^([a-z][a-z0-9]*):([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/**
 * Where a sponsor's README mention points: its own directory entry when it
 * names one (`entry` as `category:slug`, or `entrySlug` for an MCP entry),
 * otherwise its direct HTTPS `url`. Referral links are refused.
 */
function sponsorLink(sponsor, hasEntry) {
  const { name, campaign } = sponsor;
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.trim().length > 100 ||
    /[\r\n]/.test(name) ||
    typeof campaign !== "string" ||
    !CAMPAIGN.test(campaign) ||
    campaign.length > 80
  ) {
    throw new Error("README sponsor must have a name and a campaign slug.");
  }

  const entry =
    typeof sponsor.entry === "string"
      ? sponsor.entry
      : typeof sponsor.entrySlug === "string"
        ? `mcp:${sponsor.entrySlug}`
        : "";
  let url;
  if (entry) {
    const [, category, slug] = ENTRY.exec(entry) ?? [];
    if (!category || !hasEntry(category, slug)) {
      throw new Error("README sponsor entry must be a published entry.");
    }
    url = new URL(`https://heyclau.de/entry/${category}/${slug}`);
  } else {
    try {
      url = new URL(sponsor.url);
    } catch {
      url = null;
    }
    if (
      !url ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      hasAffiliatePath(url) ||
      [...url.searchParams.keys()].some((key) => {
        const name = key.trim().toLowerCase();
        return (
          isAffiliateParam(name) ||
          /^(aff_?id|ref_?code|referrer|referral_?id)$/.test(name)
        );
      })
    ) {
      throw new Error(
        "README sponsor needs a published entry or a direct HTTPS url.",
      );
    }
  }
  url.searchParams.set("utm_source", "github");
  url.searchParams.set("utm_medium", "sponsorship");
  url.searchParams.set("utm_campaign", campaign);
  return { name: name.trim(), href: url.href };
}

/** The sponsors still inside their window, each with its README link. */
export function currentReadmeSponsors(sponsor, hasEntry, now = Date.now()) {
  return readmeSponsorList(sponsor)
    .filter((item) => !readmeSponsorExpired(item, now))
    .map((item) => sponsorLink(item, hasEntry));
}
