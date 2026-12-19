// The source-repo signals file: stars, forks and last update per GitHub repo,
// read from the site's D1 table `source_repo_signals` at deploy time and handed
// to scripts/build-content-index.mjs. Committed artifacts never carry these
// values (they change daily); only a deploy build does.
//
// Pure shaping, so both ends of the file can be unit-tested.

export const SOURCE_REPO_SIGNALS_QUERY =
  "SELECT repo, stars, forks, repo_updated_at FROM source_repo_signals WHERE status = 'ok'";

const isCount = (value) => Number.isInteger(value) && value >= 0;
const REPO_KEY = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/;

/**
 * The file's content from a D1 REST query response. Throws when the response
 * is not a successful result, so a caller never writes a file from an error.
 */
export function signalsFileFromD1Response(payload, generatedAt) {
  const rows = payload?.result?.[0]?.results;
  if (payload?.success !== true || !Array.isArray(rows)) {
    const message = payload?.errors?.[0]?.message;
    throw new Error(
      `D1 did not return source repo signals${message ? `: ${message}` : "."}`,
    );
  }
  const signals = {};
  for (const row of rows) {
    const repo = String(row?.repo ?? "").toLowerCase();
    if (!REPO_KEY.test(repo)) continue;
    const signal = {
      ...(isCount(row.stars) ? { stars: row.stars } : {}),
      ...(isCount(row.forks) ? { forks: row.forks } : {}),
      ...(typeof row.repo_updated_at === "string" && row.repo_updated_at
        ? { updatedAt: row.repo_updated_at }
        : {}),
    };
    if (Object.keys(signal).length) signals[repo] = signal;
  }
  return { schemaVersion: 1, generatedAt, signals };
}

/**
 * Repo stats by lowercase `owner/repo`, from the file's parsed content. A file
 * of another shape yields an empty map: stars are optional, a build is not.
 */
export function repoStatsFromSignalsFile(value) {
  const stats = new Map();
  const signals = value?.schemaVersion === 1 ? value.signals : null;
  if (!signals || typeof signals !== "object" || Array.isArray(signals))
    return stats;
  for (const [repo, signal] of Object.entries(signals)) {
    if (!REPO_KEY.test(repo) || !signal || typeof signal !== "object") continue;
    stats.set(repo, {
      stars: isCount(signal.stars) ? signal.stars : undefined,
      forks: isCount(signal.forks) ? signal.forks : undefined,
      updatedAt:
        typeof signal.updatedAt === "string" && signal.updatedAt
          ? signal.updatedAt
          : undefined,
    });
  }
  return stats;
}
