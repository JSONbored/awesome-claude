import { hostedServiceOf, listsRepoItself } from "@heyclaude/registry/entry-source";

import { folderLicense, repoLicenseLabel } from "@/lib/repo-license-lib";
import { parseGitHubRepoUrl } from "@/lib/source-repo-signals-lib";
import type { Entry } from "@/types/registry";

export type EntryLicenseSource = Pick<
  Entry,
  | "category"
  | "installCommand"
  | "configSnippet"
  | "copySnippet"
  | "repoUrl"
  | "repoStats"
  | "packageLicenses"
>;

/** One stated license and exactly what it covers. */
export type EntryLicense = {
  covers: "npm package" | "PyPI package" | "source repo";
  name: string;
  license: string;
};

/**
 * Every license an entry's own software states, each with the package or
 * repository it covers. A package and its repository can differ, and a hosted
 * service's repository can hold only its clients, so a license never stands
 * for "the entry".
 */
export function entryLicenses(entry: EntryLicenseSource): EntryLicense[] {
  const own = folderLicense(entry.repoUrl);
  const repoLicense =
    own?.license ?? (listsRepoItself(entry) ? repoLicenseLabel(entry.repoStats) : undefined);
  const repo = parseGitHubRepoUrl(entry.repoStats?.url);
  return [
    ...(entry.packageLicenses ?? []).map(({ registry, name, license }) => ({
      covers: registry === "npm" ? ("npm package" as const) : ("PyPI package" as const),
      name,
      license,
    })),
    ...(repoLicense && repo
      ? [
          {
            covers: "source repo" as const,
            name: own?.name ?? `${repo.owner}/${repo.repo}`,
            license: repoLicense,
          },
        ]
      : []),
  ];
}

/**
 * Whether two statements name the same license. GitHub still uses SPDX's retired
 * IDs such as GPL-3.0, which leave open whether "-only" or "-or-later" applies.
 */
function agrees(a: string, b: string): boolean {
  const base = (license: string) => license.replace(/-(?:only|or-later)$/, "");
  return a === b || base(a) === b || a === base(b);
}

/**
 * The header line: one license when everything agrees, else each with what it
 * covers. An entry that only connects to a hosted service gets none, because
 * the line has no room to say what the license leaves out. Its FAQ answer does.
 */
export function licenseSummary(entry: EntryLicenseSource): string | undefined {
  const licenses = entryLicenses(entry);
  const [first] = licenses;
  if (!first || (hostedServiceOf(entry) && !entry.packageLicenses?.length)) return undefined;
  if (licenses.length > 1 && licenses.every((item) => agrees(item.license, first.license)))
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
  const host = hostedServiceOf(entry);
  return host ? `${stated} This does not cover the hosted service at ${host}.` : stated;
}
