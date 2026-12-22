import { FOLDER_LICENSES, REPO_LICENSE_NOTES, REPO_LICENSES } from "@/data/repo-licenses";
import { parseGitHubRepoUrl } from "@/lib/source-repo-signals-lib";
import type { RepoStats } from "@/types/registry";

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

/** The linked folder of a shared repository and its license, if it has its own. */
export function folderLicense(repoUrl: string | undefined) {
  const [, repo, folder] =
    /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/[^/]+\/(.+?)\/?$/.exec(repoUrl ?? "") ?? [];
  const name = `${repo}/${folder}`;
  const license = FOLDER_LICENSES[name.toLowerCase()];
  return license ? { name, license } : undefined;
}
