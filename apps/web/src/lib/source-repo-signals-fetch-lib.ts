import { parseAbbreviatedCount } from "@heyclaude/registry/presentation";

import {
  GITHUB_API_VERSION,
  REQUEST_TIMEOUT_MS,
  parseGitHubRepoUrl,
} from "@/lib/source-repo-signals-lib";

type Fetcher = typeof fetch;

export function parseGitHubRepoKey(repoKey: string) {
  const normalized = String(repoKey || "").trim();
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments.length !== 2 || segments.some((segment) => !segment)) {
    return null;
  }
  const parsed = parseGitHubRepoUrl(`https://github.com/${normalized}`);
  if (!parsed) return null;
  return { owner: parsed.owner, repo: parsed.repo };
}

export function buildGitHubRepoApiUrl(owner: string, repo: string) {
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export function buildShieldsStarsUrl(owner: string, repo: string) {
  return `https://img.shields.io/github/stars/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}.json`;
}

/**
 * The license as SPDX writes it: an ID, NOASSERTION for one GitHub found but
 * cannot name, or NONE for a repository without one. Undefined when the answer
 * does not say.
 */
function licenseId(license: unknown) {
  if (license === undefined) return undefined;
  if (license === null) return "NONE";
  const id = (license as { spdx_id?: unknown }).spdx_id;
  return typeof id === "string" && id ? id : "NOASSERTION";
}

export function parseGitHubRepoApiPayload(data: Record<string, unknown>) {
  if (data.private === true) throw new Error("github_api_private_repo");

  return {
    stars: typeof data.stargazers_count === "number" ? data.stargazers_count : null,
    forks: typeof data.forks_count === "number" ? data.forks_count : null,
    // The last push. GitHub's `updated_at` moves with every new star.
    repoUpdatedAt: typeof data.pushed_at === "string" ? data.pushed_at : null,
    license: licenseId(data.license),
    archived: typeof data.archived === "boolean" ? data.archived : undefined,
  };
}

export function parseShieldsStarsPayload(payload: { value?: string; message?: string }) {
  const stars = parseAbbreviatedCount(payload.value ?? payload.message);
  if (stars === null) return null;
  return { stars, forks: null, repoUpdatedAt: null };
}

async function fetchShieldsStars(repo: { owner: string; repo: string }, fetcher: Fetcher) {
  try {
    const response = await fetcher(buildShieldsStarsUrl(repo.owner, repo.repo), {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { value?: string; message?: string };
    return parseShieldsStarsPayload(payload);
  } catch {
    return null;
  }
}

export type FetchedSourceSignal = {
  stars: number | null;
  forks: number | null;
  repoUpdatedAt: string | null;
  /** Missing when the answer does not say, as when only Shields answered. */
  license?: string | null;
  archived?: boolean;
};

export async function fetchGitHubSourceSignal(
  repoKey: string,
  fetcher: Fetcher = fetch,
  options: { githubToken?: string | null } = {},
): Promise<FetchedSourceSignal> {
  const parsed = parseGitHubRepoKey(repoKey);
  if (!parsed) throw new Error(`invalid_repo:${repoKey}`);
  const { owner, repo } = parsed;

  const headers: HeadersInit = {
    accept: "application/vnd.github+json",
    "user-agent": "heyclau.de-source-signals",
    "x-github-api-version": GITHUB_API_VERSION,
  };
  const token = String(options.githubToken || "").trim();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetcher(buildGitHubRepoApiUrl(owner, repo), {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const fallback = await fetchShieldsStars({ owner, repo }, fetcher);
    if (fallback) return fallback;
    throw new Error(`github_api_${response.status}`);
  }

  const data = (await response.json()) as Record<string, unknown>;
  return parseGitHubRepoApiPayload(data);
}
