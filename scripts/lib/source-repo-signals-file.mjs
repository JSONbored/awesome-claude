// The source-repo signals file: stars, forks, last push, license and archive state per GitHub repo,
// read from the site's D1 table `source_repo_signals` at deploy time and handed
// to scripts/build-content-index.mjs. Committed artifacts never carry these
// values (they change daily); only a deploy build does.
//
// Pure shaping, so both ends of the file can be unit-tested.

// Every row: a repo whose latest fetch failed keeps the values of its last
// good fetch, and the Worker shows those too. `status` and `last_error` are
// read only for the summary the fetch step prints.
export const SOURCE_REPO_SIGNALS_QUERY =
  "SELECT repo, stars, forks, pushed_at, license, archived, status, last_error FROM source_repo_signals";

const isCount = (value) => Number.isInteger(value) && value >= 0;
const REPO_KEY = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/;
const isSpdxId = (value) =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(value);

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
      ...(typeof row.pushed_at === "string" && row.pushed_at
        ? { updatedAt: row.pushed_at }
        : {}),
      ...(isSpdxId(row.license) ? { license: row.license } : {}),
      ...(row.archived === null || row.archived === undefined
        ? {}
        : { archived: row.archived === 1 }),
    };
    if (Object.keys(signal).length) signals[repo] = signal;
  }
  return { schemaVersion: 1, generatedAt, signals };
}

/**
 * One line per fact about the table's coverage, for the deploy log: how many
 * repos have values, how many failed their latest fetch, and the commonest
 * failure reasons. Reasons are the refresh job's own error codes.
 */
export function summarizeD1SignalRows(payload) {
  const rows = payload?.result?.[0]?.results;
  if (!Array.isArray(rows)) return [];
  const failed = rows.filter((row) => row?.status === "error");
  const withoutValues = rows.filter(
    (row) => !isCount(row?.stars) && !isCount(row?.forks),
  );
  const reasons = new Map();
  for (const row of failed) {
    const reason = String(row.last_error || "unknown")
      .replace(/[^A-Za-z0-9_:./ -]/g, "")
      .slice(0, 60);
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const top = [...reasons]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([reason, count]) => `${reason} x${count}`);
  return [
    `${rows.length} repos tracked, ${withoutValues.length} without stars or forks`,
    `${failed.length} failed their latest fetch${top.length ? `: ${top.join(", ")}` : ""}`,
  ];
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
      license: isSpdxId(signal.license) ? signal.license : undefined,
      archived:
        typeof signal.archived === "boolean" ? signal.archived : undefined,
    });
  }
  return stats;
}

/**
 * Puts a repo's stats on an entry, in the fields the registry artifacts read.
 * That it is archived counts only for an entry that `depends` on it. For
 * another one, and for a repository that was not asked yet, nothing is said.
 */
export function applyRepoStats(entry, stats, depends) {
  entry.githubStars = stats.stars ?? null;
  entry.githubForks = stats.forks ?? null;
  entry.repoUpdatedAt = stats.updatedAt ?? null;
  entry.repoLicense = stats.license ?? null;
  entry.repoArchived = stats.archived
    ? depends || null
    : (stats.archived ?? null);
}
