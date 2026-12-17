import {
  normalizeBrandDomain,
  shouldAutoResolveBrandAsset,
} from "@heyclaude/registry/brand-assets";

/**
 * Which stored icon an entry may show. Shared by the site and by
 * `scripts/sync-entry-icons.ts`, so the files the script stores are exactly
 * the ones the site asks for.
 */
export type EntryIconTarget = {
  title?: string;
  name?: string;
  brandName?: string;
  brandDomain?: string;
  brandAssetSource?: string;
  repoUrl?: string;
  tags?: readonly string[];
};

function clean(value: unknown) {
  return String(value ?? "").trim();
}

/**
 * The domain whose own icon represents this entry, or "". A hosting domain
 * such as github.com counts only for the brand that owns it, so a community
 * project hosted there never wears the host's logo.
 */
export function entryIconDomain(target: EntryIconTarget | null | undefined): string {
  if (!target) return "";
  if (clean(target.brandAssetSource).toLowerCase() === "none") return "";
  const domain = normalizeBrandDomain(target.brandDomain);
  if (!domain) return "";
  const allowed = shouldAutoResolveBrandAsset(domain, {
    brandName: clean(target.brandName) || clean(target.name),
    title: clean(target.title) || clean(target.name),
    tags: Array.isArray(target.tags) ? [...target.tags] : [],
  });
  return allowed ? domain : "";
}

const GITHUB_OWNER = /^https:\/\/github\.com\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)(?:\/|$)/i;

/** The GitHub account that owns the entry's source repository, lower-cased, or "". */
export function entryIconOwner(target: EntryIconTarget | null | undefined): string {
  const match = GITHUB_OWNER.exec(clean(target?.repoUrl));
  return match ? match[1].toLowerCase() : "";
}

export const ENTRY_ICON_BASE = "/entry-icons";

export function entryIconDomainPath(domain: string) {
  return `${ENTRY_ICON_BASE}/d/${domain}.webp`;
}

export function entryIconOwnerPath(owner: string) {
  return `${ENTRY_ICON_BASE}/gh/${owner}.webp`;
}
