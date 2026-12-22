import { REPO_LICENSE_NOTES, REPO_LICENSES } from "@/data/repo-licenses";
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
  return REPO_LICENSES[repo] ?? (license === "NONE" ? "none stated" : "custom, see the repository");
}

/**
 * Whether the linked repository is the listed software, so that its license
 * belongs next to the title. An MCP entry links its server's source. A skill
 * counts when its install command names the repository. Any other entry can
 * link the project it works on or refers to.
 */
export function listsRepoItself(
  entry: Pick<Entry, "category" | "installCommand" | "repoStats">,
): boolean {
  if (entry.category === "mcp") return true;
  if (entry.category !== "skills") return false;
  const repo = parseGitHubRepoUrl(entry.repoStats?.url)?.key;
  return Boolean(repo && entry.installCommand?.toLowerCase().includes(repo));
}
