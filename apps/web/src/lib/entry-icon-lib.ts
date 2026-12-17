import manifest from "./entry-icons.json";
import { displayableBrandIconUrl, type BrandIconTarget } from "./brand-icons-lib";
import {
  entryIconDomain,
  entryIconDomainPath,
  entryIconOwner,
  entryIconOwnerPath,
  type EntryIconTarget,
} from "./entry-icon-keys-lib";

const DOMAINS = new Set<string>(manifest.domains);
const OWNERS = new Set<string>(manifest.owners);

/**
 * The icon to show for an entry, or undefined when it has none.
 *
 * A stored file comes first: the project's own icon, then the avatar of the
 * GitHub organization that owns its source. Stored files are small static
 * assets, so a page of cards makes no API calls. An entry added since the
 * last sync falls back to its resolved brand icon.
 */
export function entryIconUrl(
  target: (EntryIconTarget & BrandIconTarget) | null | undefined,
): string | undefined {
  if (!target) return undefined;
  const domain = entryIconDomain(target);
  if (domain && DOMAINS.has(domain)) return entryIconDomainPath(domain);
  const resolved = displayableBrandIconUrl(target);
  if (resolved) return resolved;
  const owner = entryIconOwner(target);
  if (owner && OWNERS.has(owner)) return entryIconOwnerPath(owner);
  return undefined;
}
