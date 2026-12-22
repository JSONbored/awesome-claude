import { parseGitHubRepoUrl as parseCanonicalGitHubRepoUrl } from "@heyclaude/registry/source-repo";

export const GITHUB_API_VERSION = "2022-11-28";
export const REQUEST_TIMEOUT_MS = 5000;
export const DEFAULT_REFRESH_LIMIT = 25;
export const REFRESH_STALE_MS = 24 * 60 * 60 * 1000;
/** Error rows reuse `fetchedAt` as last-attempt time; wait this long before retrying. */
export const ERROR_REFRESH_BACKOFF_MS = 7 * 24 * 60 * 60 * 1000;

type EntryWithRepoStats = {
  repoUrl?: string | null;
  githubStars?: number | null;
  githubForks?: number | null;
  repoUpdatedAt?: string | null;
  repoLicense?: string | null;
  repoArchived?: boolean | null;
  repoStats?: {
    repository?: string;
    url?: string;
    stars?: number | null;
    forks?: number | null;
    updatedAt?: string | null;
    license?: string | null;
    archived?: boolean;
    appliesTo?: string;
    label?: string;
  };
};

export type SourceRepoSignal = {
  repo: string;
  stars: number | null;
  forks: number | null;
  /** The last push. */
  repoUpdatedAt: string | null;
  license: string | null;
  /** Whether the owner has archived it, or null when it was never asked. */
  archived: boolean | null;
  fetchedAt: string;
  status: "ok" | "error";
  lastError: string | null;
};

export type SourceRepoSignalState = {
  available: boolean;
  signals: Map<string, SourceRepoSignal>;
};

type SourceRepoSignalRow = {
  repo: string;
  stars: number | null;
  forks: number | null;
  pushed_at: string | null;
  license: string | null;
  archived: number | null;
  fetched_at: string;
  status: "ok" | "error";
  last_error: string | null;
};

export function parseGitHubRepoUrl(value: unknown) {
  // Delegate to the shared canonical parser (handles www., the scp/SSH short
  // form, and the git+/git:// schemes). The source-signal cache keys repos
  // case-insensitively, so lowercase the dedup key here.
  const parsed = parseCanonicalGitHubRepoUrl(value);
  if (!parsed) return null;

  const { owner, repo } = parsed;
  return { owner, repo, key: `${owner}/${repo}`.toLowerCase() };
}

function sourceRepoForEntry(entry: EntryWithRepoStats) {
  return parseGitHubRepoUrl(entry.repoUrl || entry.repoStats?.url);
}

export function normalizeSourceRepoSignalRow(row: SourceRepoSignalRow): SourceRepoSignal {
  return {
    repo: String(row.repo || "").toLowerCase(),
    stars: typeof row.stars === "number" ? row.stars : null,
    forks: typeof row.forks === "number" ? row.forks : null,
    repoUpdatedAt: row.pushed_at || null,
    license: row.license || null,
    archived: typeof row.archived === "number" ? row.archived === 1 : null,
    fetchedAt: row.fetched_at,
    status: row.status === "error" ? "error" : "ok",
    lastError: row.last_error || null,
  };
}

export function collectSourceRepos(entries: readonly EntryWithRepoStats[]) {
  return [
    ...new Set(
      entries
        .map(sourceRepoForEntry)
        .filter((repo): repo is NonNullable<ReturnType<typeof sourceRepoForEntry>> => Boolean(repo))
        .map((repo) => repo.key),
    ),
  ].sort();
}

function stripVolatileRepoStats<T extends EntryWithRepoStats>(entry: T): T {
  const {
    githubStars: _githubStars,
    githubForks: _githubForks,
    repoUpdatedAt: _repoUpdatedAt,
    repoLicense: _repoLicense,
    repoArchived: _repoArchived,
    repoStats: _repoStats,
    ...rest
  } = entry;
  return rest as T;
}

export function applySourceRepoSignal<T extends EntryWithRepoStats>(
  entry: T,
  state: SourceRepoSignalState,
): T {
  const repo = sourceRepoForEntry(entry);
  if (!repo) return entry;
  if (!state.available) return entry;

  const signal = state.signals.get(repo.key);
  if (!signal) return stripVolatileRepoStats(entry);

  const hasSignal =
    typeof signal.stars === "number" ||
    typeof signal.forks === "number" ||
    Boolean(signal.repoUpdatedAt);
  if (!hasSignal) return stripVolatileRepoStats(entry);

  const repoStats = {
    ...(entry.repoStats ?? {}),
    repository: entry.repoStats?.repository ?? repo.key,
    url: entry.repoStats?.url ?? entry.repoUrl ?? `https://github.com/${repo.key}`,
    appliesTo: entry.repoStats?.appliesTo ?? "listing_source_repo",
    label: entry.repoStats?.label ?? "Source repo",
    ...(typeof signal.stars === "number" ? { stars: signal.stars } : {}),
    ...(typeof signal.forks === "number" ? { forks: signal.forks } : {}),
    ...(signal.repoUpdatedAt ? { updatedAt: signal.repoUpdatedAt } : {}),
    license: signal.license ?? undefined,
    archived: signal.archived || undefined,
  };

  return {
    ...entry,
    githubStars: signal.stars,
    githubForks: signal.forks,
    repoUpdatedAt: signal.repoUpdatedAt,
    repoLicense: signal.license,
    repoArchived: signal.archived,
    repoStats,
  };
}

export function refreshLimit(value: unknown) {
  // An unset limit arrives as "" (getEnvString) or null. Number() turns both into 0, which the clamp below would
  // raise to 1: one repo a run. Treat them as unset.
  if (value === null || (typeof value === "string" && !value.trim())) return DEFAULT_REFRESH_LIMIT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_REFRESH_LIMIT;
  return Math.max(1, Math.min(100, Math.trunc(parsed)));
}

export function shouldRefreshSourceRepoSignal(signal: SourceRepoSignal | undefined, nowMs: number) {
  if (!signal) return true;
  const fetchedMs = Date.parse(signal.fetchedAt);
  if (!Number.isFinite(fetchedMs)) return true;
  const ageMs = nowMs - fetchedMs;
  if (signal.status === "error") {
    // Permanently-broken / rate-limited repos must not consume every run's budget.
    return ageMs > ERROR_REFRESH_BACKOFF_MS;
  }
  // GitHub always answers with a license, if only NONE, and with an archive state. A row without one was stored
  // before this was read.
  return signal.license === null || signal.archived === null || ageMs > REFRESH_STALE_MS;
}

/**
 * Never-read repos first, then the rows read longest ago. More fall due in a
 * day than the job reads, so any other order leaves some without a turn. A
 * broken repo is due once per backoff, so it cannot crowd out the rest.
 */
export function compareSourceRepoRefreshPriority(
  a: SourceRepoSignal | undefined,
  b: SourceRepoSignal | undefined,
) {
  return (a?.fetchedAt ?? "").localeCompare(b?.fetchedAt ?? "");
}
