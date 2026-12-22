import { FOLDER_LICENSES, REPO_LICENSE_NOTES, REPO_LICENSES } from "@/data/repo-licenses";
import { parseGitHubRepoUrl } from "@/lib/source-repo-signals-lib";
import type { Entry, RepoStats } from "@/types/registry";

/**
 * A source repository's license in words: the SPDX ID GitHub reports, else what
 * the repository's own files state. Undefined while nothing is known yet.
 */
export function repoLicenseLabel(stats: RepoStats | undefined): string | undefined {
  const license = stats?.license;
  if (!license) return undefined;
  const repo = parseGitHubRepoUrl(stats.url)?.key ?? "";
  if (license !== "NOASSERTION" && license !== "NONE") {
    const note = REPO_LICENSE_NOTES[repo];
    return note ? `${license}, ${note}` : license;
  }
  return (
    REPO_LICENSES[repo] ?? (license === "NONE" ? "no license file" : "custom, see the repository")
  );
}

/**
 * The folder and the license of an entry whose part of a shared repository has a
 * license of its own. The build shortens an entry's link to the repository, so
 * the link does not tell.
 */
export function folderLicense({
  category,
  slug,
}: Pick<Entry, "category" | "slug">): { folder: string; license: string } | undefined {
  return FOLDER_LICENSES[`${category}/${slug}`];
}
