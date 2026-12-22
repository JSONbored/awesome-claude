import { classifyTransport, hostingOf } from "@/lib/mcp-stats-lib";
import { listsRepoItself, repoLicenseLabel } from "@/lib/repo-license-lib";
import { parseGitHubRepoUrl } from "@/lib/source-repo-signals-lib";
import type { Entry } from "@/types/registry";

export type EntryLicenseSource = Pick<
  Entry,
  "category" | "installCommand" | "configSnippet" | "copySnippet" | "repoStats" | "packageLicenses"
>;

/** One stated license and exactly what it covers. */
export type EntryLicense = {
  covers: "npm package" | "PyPI package" | "source repo";
  name: string;
  license: string;
};

const isHosted = (entry: EntryLicenseSource) =>
  entry.category === "mcp" && hostingOf(classifyTransport(entry)) === "Remote (hosted)";

/**
 * Every license an entry's own software states, each with the package or
 * repository it covers. A package and its repository can differ, and a hosted
 * server's repository can hold only its clients, so a license never stands for
 * "the entry".
 */
export function entryLicenses(entry: EntryLicenseSource): EntryLicense[] {
  // What a hosted entry installs is a bridge to the server, not the server.
  const packages = isHosted(entry) ? [] : (entry.packageLicenses ?? []);
  const repoLicense = listsRepoItself(entry) ? repoLicenseLabel(entry.repoStats) : undefined;
  const repo = parseGitHubRepoUrl(entry.repoStats?.url);
  return [
    ...packages.map(({ registry, name, license }) => ({
      covers: registry === "npm" ? ("npm package" as const) : ("PyPI package" as const),
      name,
      license,
    })),
    ...(repoLicense && repo
      ? [
          {
            covers: "source repo" as const,
            name: `${repo.owner}/${repo.repo}`,
            license: repoLicense,
          },
        ]
      : []),
  ];
}

/** SPDX retired IDs such as GPL-3.0, which GitHub still uses, in favor of -only and -or-later. */
const family = (license: string) => license.replace(/-(?:only|or-later)$/, "");

/**
 * The header line: one license when everything agrees, else each with what it
 * covers. A hosted server gets none, because its repository can hold another
 * product and the line has no room to say so. Its FAQ answer does.
 */
export function licenseSummary(entry: EntryLicenseSource): string | undefined {
  const licenses = isHosted(entry) ? [] : entryLicenses(entry);
  if (!licenses.length) return undefined;
  const [first] = licenses;
  if (
    licenses.length > 1 &&
    licenses.every((item) => family(item.license) === family(first.license))
  )
    return `license: ${first.license}`;
  return licenses.map((item) => `${item.covers} license: ${item.license}`).join(" · ");
}

/** The FAQ answer: "npm package a: ISC. Source repo b/c: MIT." */
export function licenseAnswer(entry: EntryLicenseSource): string | undefined {
  const licenses = entryLicenses(entry);
  if (!licenses.length) return undefined;
  const stated = licenses
    .map(({ covers, name, license }) => `${covers} ${name}: ${license}.`)
    .join(" ")
    .replace("source repo ", "Source repo ");
  return isHosted(entry)
    ? `${stated} The server itself runs as a hosted service, which this does not cover.`
    : stated;
}
