// What a submitted entry's destinations say about it: referral links in the
// repository README and on the pages the entry links to, and how old the
// repository and its owner's account are. Pure logic
// for scripts/scan-submission-destination.mjs. Every result is a note for the
// reviewer. None of them decides a submission.

const REFERRAL_PARAMS = new Set([
  "aff",
  "aff_id",
  "affiliate",
  "affiliate_id",
  "coupon",
  "fpr",
  "invite",
  "invite_code",
  "invitecode",
  "irclickid",
  "partner_id",
  "ref",
  "ref_id",
  "refcode",
  "referral",
  "referral_code",
  "referralcode",
  "referrer",
  "via",
]);

// `ref` on these hosts names a git ref or a badge style, never a person.
const REF_IS_NOT_REFERRAL =
  /(?:^|\.)(?:github\.com|githubusercontent\.com|shields\.io|gitlab\.com|npmjs\.com)$/;

const REFERRAL_PATH = /\/(?:referrals?|affiliates?|invite)\/[^/]+/i;

// Hosts whose short links exist to credit the person who shared them.
const REFERRAL_HOSTS = new Map([
  ["m.do.co", /^\/c\//],
  ["amzn.to", /^\/./],
]);

export const NEW_REPOSITORY_DAYS = 30;
export const NEW_ACCOUNT_DAYS = 30;

/** `{ owner, repo }` for a github.com repository URL, otherwise null. */
export function githubRepoOf(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.protocol !== "https:") return null;
    if (url.hostname.toLowerCase().replace(/^www\./, "") !== "github.com")
      return null;
    const [owner, repo] = url.pathname.split("/").filter(Boolean);
    if (!owner || !repo) return null;
    const name = repo.replace(/\.git$/i, "");
    if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(name)) return null;
    return { owner, repo: name };
  } catch {
    return null;
  }
}

/** The GitHub repositories an entry names as its source, without duplicates. */
export function entryRepositories(entry = {}) {
  const urls = [
    entry.repoUrl,
    entry.sourceUrl,
    entry.githubUrl,
    ...(Array.isArray(entry.sourceUrls) ? entry.sourceUrls : []),
  ];
  const seen = new Set();
  const repos = [];
  for (const url of urls) {
    const repo = githubRepoOf(url);
    if (!repo) continue;
    const key = `${repo.owner}/${repo.repo}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    repos.push(repo);
  }
  return repos;
}

export const MAX_PAGES = 6;

function isPublicWebUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":"))
    return false;
  return !/(?:^|\.)(?:localhost|local|internal|lan|test|invalid|example)$/.test(
    host,
  );
}

/**
 * The web pages an entry sends its reader to: the website, the documentation
 * and the links in its body. GitHub is left out (the repository scan reads
 * it), and so is anything that is not a public https address.
 *
 * @param {Record<string, unknown>} [entry] frontmatter
 * @param {unknown} [body] the Markdown under the frontmatter
 * @returns {string[]} at most MAX_PAGES URLs, without fragments
 */
export function entryPages(entry = {}, body = "") {
  const candidates = [
    entry.websiteUrl,
    entry.documentationUrl,
    ...extractUrls(body),
  ];
  const pages = [];
  for (const candidate of candidates) {
    const text = String(candidate ?? "").trim();
    if (!isPublicWebUrl(text)) continue;
    const url = new URL(text);
    if (REF_IS_NOT_REFERRAL.test(url.hostname.toLowerCase())) continue;
    url.hash = "";
    const page = url.toString();
    if (!pages.includes(page)) pages.push(page);
    if (pages.length >= MAX_PAGES) break;
  }
  return pages;
}

/**
 * One fetched page: its referral links, or a note that it could not be read.
 *
 * @param {{ url: string, html?: string | null }} input
 */
export function scanPage({ url, html }) {
  return {
    url,
    read: html != null,
    referralLinks: html == null ? [] : referralLinks(html).slice(0, 10),
  };
}

/** Every http(s) URL in a Markdown or HTML text, in order, without duplicates. */
export function extractUrls(text) {
  const urls = [];
  // Pages repeat their links inside HTML attributes (`&amp;`) and embedded
  // JSON (`\\u0026`); both spell the same `&`.
  const source = String(text ?? "").replace(/&amp;|\\u0026/g, "&");
  for (const match of source.matchAll(/https?:\/\/[^\s<>"'`)\]\\]+/g)) {
    const url = match[0].replace(/[.,;:!?*_]+$/, "");
    if (!urls.includes(url)) urls.push(url);
  }
  return urls;
}

/**
 * Why a URL looks like a referral link, or "" when it does not.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function referralSignal(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return "";
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const [key, paramValue] of url.searchParams) {
    const name = key.toLowerCase();
    if (!REFERRAL_PARAMS.has(name) || !paramValue.trim()) continue;
    if (name === "ref" && REF_IS_NOT_REFERRAL.test(host)) continue;
    return `parameter ${key}`;
  }
  if (REFERRAL_HOSTS.get(host)?.test(url.pathname)) return `${host} link`;
  if (!REF_IS_NOT_REFERRAL.test(host) && REFERRAL_PATH.test(url.pathname))
    return "referral path";
  return "";
}

/** The referral-looking links in a README: `[{ url, reason }]`. */
export function referralLinks(text) {
  const links = [];
  for (const url of extractUrls(text)) {
    const reason = referralSignal(url);
    if (reason) links.push({ url, reason });
  }
  return links;
}

function ageInDays(createdAt, now) {
  const created = Date.parse(String(createdAt ?? ""));
  if (!Number.isFinite(created)) return null;
  return Math.floor((now - created) / 86_400_000);
}

/**
 * Notes about a repository and its owner from the GitHub API objects.
 *
 * @param {{ repository?: Record<string, unknown> | null, owner?: Record<string, unknown> | null }} facts
 * @param {number} now milliseconds since the epoch
 * @returns {string[]}
 */
export function repositoryNotes({ repository, owner } = {}, now = Date.now()) {
  const notes = [];
  if (!repository)
    return ["Repository could not be read. It may be private or gone."];
  const repoAge = ageInDays(repository.created_at, now);
  if (repoAge !== null && repoAge < NEW_REPOSITORY_DAYS)
    notes.push(
      `Repository was created ${repoAge} day${repoAge === 1 ? "" : "s"} ago.`,
    );
  if (repository.archived) notes.push("Repository is archived.");
  if (repository.fork) notes.push("Repository is a fork.");
  const accountAge = ageInDays(owner?.created_at, now);
  if (accountAge !== null && accountAge < NEW_ACCOUNT_DAYS)
    notes.push(
      `Owner account was created ${accountAge} day${accountAge === 1 ? "" : "s"} ago.`,
    );
  return notes;
}

/**
 * One scanned repository: its notes and README referral links.
 *
 * @param {{ repo: { owner: string, repo: string }, repository?: Record<string, unknown> | null, owner?: Record<string, unknown> | null, readme?: string | null }} input
 * @param {number} now
 */
export function scanRepository(
  { repo, repository, owner, readme },
  now = Date.now(),
) {
  const notes = repositoryNotes({ repository, owner }, now);
  if (repository && readme == null) notes.push("Repository has no README.");
  return {
    repository: `${repo.owner}/${repo.repo}`,
    notes,
    referralLinks: referralLinks(readme ?? ""),
  };
}

const code = (value) =>
  `\`${String(value)
    .replace(/[`\r\n]+/g, " ")
    .slice(0, 300)}\``;

/**
 * The Markdown report for a pull request's entries.
 *
 * @param {{ file: string, repositories: ReturnType<typeof scanRepository>[], pages?: ReturnType<typeof scanPage>[] }[]} entries
 */
export function renderDestinationReport(entries = []) {
  const lines = ["## Destination scan", ""];
  if (!entries.length) {
    lines.push("No content entry in this pull request.", "");
    return lines.join("\n");
  }
  lines.push(
    "Notes for the reviewer from each entry's GitHub repository and the pages it links to. Nothing here decides the submission.",
    "",
  );
  for (const entry of entries) {
    lines.push(`### ${code(entry.file)}`, "");
    for (const page of entry.pages ?? []) {
      if (!page.read) {
        lines.push(`- ${code(page.url)}: could not be read.`);
      } else if (page.referralLinks.length) {
        lines.push(`- ${code(page.url)}:`);
        for (const link of page.referralLinks)
          lines.push(
            `  - Page link looks like a referral (${link.reason}): ${code(link.url)}`,
          );
      } else {
        lines.push(`- ${code(page.url)}: nothing to note.`);
      }
    }
    if (!entry.repositories.length) {
      lines.push("- Names no GitHub repository.", "");
      continue;
    }
    for (const result of entry.repositories) {
      const findings = [
        ...result.notes,
        ...result.referralLinks.map(
          (link) =>
            `README link looks like a referral (${link.reason}): ${code(link.url)}`,
        ),
      ];
      if (!findings.length) {
        lines.push(`- ${code(result.repository)}: nothing to note.`);
        continue;
      }
      lines.push(`- ${code(result.repository)}:`);
      for (const finding of findings) lines.push(`  - ${finding}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
