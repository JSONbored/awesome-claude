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
  return (
    REPO_LICENSES[repo] ?? (license === "NONE" ? "no license file" : "custom, see the repository")
  );
}

/**
 * Whether the linked repository is the listed software, so that its license
 * says something about it. An MCP entry links its server's source. A skill
 * counts when its install command fetches the repository; a plain download can
 * be reference material. Any other entry can link a project it only refers to.
 */
export function listsRepoItself(
  entry: Pick<Entry, "category" | "installCommand" | "repoStats">,
): boolean {
  if (entry.category === "mcp") return true;
  const install = entry.installCommand?.toLowerCase() ?? "";
  const repo = parseGitHubRepoUrl(entry.repoStats?.url)?.key;
  return Boolean(
    entry.category === "skills" &&
    repo &&
    install.includes(repo) &&
    !/^(?:curl|wget)\b/.test(install),
  );
}
