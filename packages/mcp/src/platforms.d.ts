export const SITE_URL: "https://heyclau.de";

export function platformFeedSlug(platform: string): string;

export function buildSkillPlatformCompatibility(entry: {
  category?: string;
  slug?: string;
  platformCompatibility?: unknown[];
}): unknown[];

/** The entry with only the install command and config that serve `platform`. */
export function forInstallPlatform<T extends object>(
  entry: T,
  platform?: string,
): T & { installCommand: string; commandSyntax: string; configSnippet: string };
