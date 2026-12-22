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

// Where a config or install command points the client: a "url" field, the address after `--transport http`, or the
// one mcp-remote bridges to.
const SERVER_HOST = [
  /"(?:url|serverUrl|httpUrl)":\s*"https?:\/\/([^"/:?]+)/gi,
  /(?:--transport|-t)[= ](?:http|sse)\b[^\n]*?\s["']?https?:\/\/([^\s"'/:?]+)/gi,
  /\bmcp-remote(?:@[\w.-]+)?["',\s[\]]+https?:\/\/([^\s"'/:?]+)/gi,
];
// The reader's own machine or network, or a placeholder for it.
const OWN_HOST =
  /^(?:localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|\.(?:local|localhost|internal)$|[<>{}$[\]]|^your\b|\byour-|\bexample\b/i;

// A gateway's config can register another project's server as an example.
const EXAMPLE_HOSTS: Record<string, string> = { "mcpjungle/mcpjungle": "mcp.context7.com" };

/** The public host of the service an MCP entry connects to, if it does. */
export function hostedServiceOf(entry: EntryLicenseSource): string | undefined {
  if (entry.category !== "mcp") return undefined;
  const example = EXAMPLE_HOSTS[parseGitHubRepoUrl(entry.repoStats?.url)?.key ?? ""];
  const text = [entry.configSnippet, entry.copySnippet, entry.installCommand]
    .filter(Boolean)
    .join("\n");
  return SERVER_HOST.flatMap((pattern) => [...text.matchAll(pattern)])
    .map(([, host]) => host.replace(/^[A-Z][A-Z_]*\./, "")) // ACCOUNT.example.com
    .find((host) => host.includes(".") && !OWN_HOST.test(host) && host !== example);
}

/**
 * Every license an entry's own software states, each with the package or
 * repository it covers. A package and its repository can differ, and a hosted
 * service's repository can hold only its clients, so a license never stands
 * for "the entry".
 */
export function entryLicenses(entry: EntryLicenseSource): EntryLicense[] {
  const repoLicense = listsRepoItself(entry) ? repoLicenseLabel(entry.repoStats) : undefined;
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
            name: `${repo.owner}/${repo.repo}`,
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
