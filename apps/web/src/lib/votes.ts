import { getSiteDb, type D1DatabaseLike } from "@/lib/db";
import { lastGood, rememberGood } from "@/lib/last-good";
import { chunk, D1_WHOLE_TABLE_KEY_THRESHOLD, inPlaceholders } from "@/lib/d1-batch";
import {
  getFallbackClientVotes,
  getFallbackVoteCounts,
  isValidEntryKey,
  isValidVoteClientId,
} from "@/lib/votes-lib";

export { getFallbackClientVotes, getFallbackVoteCounts, isValidEntryKey, isValidVoteClientId };

export function getVotesDb(): D1DatabaseLike | null {
  return getSiteDb();
}

async function ensureEntry(db: D1DatabaseLike, entryKey: string) {
  await db
    .prepare(
      "INSERT OR IGNORE INTO votes_entries (entry_key, upvote_count, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
    )
    .bind(entryKey, 0)
    .run();
}

export async function queryVoteCounts(db: D1DatabaseLike, keys: string[]) {
  if (!keys.length) return {};

  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = 0;

  if (keys.length > D1_WHOLE_TABLE_KEY_THRESHOLD) {
    const { results } = await db
      .prepare("SELECT entry_key, upvote_count FROM votes_entries")
      .bind()
      .all<{ entry_key: string; upvote_count: number }>();
    for (const row of results) {
      if (row.entry_key in counts) counts[row.entry_key] = Number(row.upvote_count ?? 0);
    }
    // One kept answer for the whole read: a key apiece would churn the bounded store on every registry-wide read.
    rememberGood("votes:table", counts);
    return counts;
  }

  for (const batch of chunk(keys)) {
    const placeholders = inPlaceholders(batch.length);
    const { results } = await db
      .prepare(
        `SELECT entry_key, upvote_count FROM votes_entries WHERE entry_key IN (${placeholders})`,
      )
      .bind(...batch)
      .all<{ entry_key: string; upvote_count: number }>();

    for (const row of results) counts[row.entry_key] = Number(row.upvote_count ?? 0);
  }

  for (const key of keys) rememberGood(`votes:${key}`, counts[key]);
  return counts;
}

/** Each key's last vote count read from D1 in this isolate, or 0: what a reader shows while D1 refuses. */
export function lastGoodVoteCounts(keys: string[]) {
  const counts = getFallbackVoteCounts(keys);
  const table = lastGood<Record<string, number>>("votes:table");
  for (const key of keys) {
    counts[key] = lastGood<number>(`votes:${key}`) ?? table?.[key] ?? counts[key];
  }
  return counts;
}

export async function safeVoteCounts(keys: string[]) {
  try {
    const db = getVotesDb();
    if (!db) {
      return {
        available: false,
        counts: getFallbackVoteCounts(keys),
      };
    }
    return {
      available: true,
      counts: await queryVoteCounts(db, keys),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("no such table: votes_entries") && !message.includes("SITE_DB")) {
      console.warn("[votes] failed to read counts", error);
    }
    return {
      available: false,
      counts: lastGoodVoteCounts(keys),
    };
  }
}

export async function queryVotesByClient(db: D1DatabaseLike, keys: string[], clientId: string) {
  if (!keys.length || !clientId) return {};

  const voted: Record<string, boolean> = {};
  for (const key of keys) voted[key] = false;

  for (const batch of chunk(keys)) {
    const placeholders = inPlaceholders(batch.length);
    const { results } = await db
      .prepare(
        `SELECT entry_key FROM votes_by_client WHERE client_id = ? AND entry_key IN (${placeholders})`,
      )
      .bind(clientId, ...batch)
      .all<{ entry_key: string }>();

    for (const row of results) voted[row.entry_key] = true;
  }

  return voted;
}

export async function toggleVote(params: {
  db: D1DatabaseLike;
  entryKey: string;
  clientId: string;
  vote: boolean;
}) {
  const { db, entryKey, clientId, vote } = params;
  await ensureEntry(db, entryKey);

  if (vote) {
    const insert = await db
      .prepare("INSERT OR IGNORE INTO votes_by_client (entry_key, client_id) VALUES (?, ?)")
      .bind(entryKey, clientId)
      .run();
    const changes = Number(insert.meta?.changes ?? 0);

    if (changes > 0) {
      await db
        .prepare(
          "UPDATE votes_entries SET upvote_count = upvote_count + 1, updated_at = CURRENT_TIMESTAMP WHERE entry_key = ?",
        )
        .bind(entryKey)
        .run();
    }
  } else {
    const del = await db
      .prepare("DELETE FROM votes_by_client WHERE entry_key = ? AND client_id = ?")
      .bind(entryKey, clientId)
      .run();
    const changes = Number(del.meta?.changes ?? 0);

    if (changes > 0) {
      await db
        .prepare(
          "UPDATE votes_entries SET upvote_count = CASE WHEN upvote_count > 0 THEN upvote_count - 1 ELSE 0 END, updated_at = CURRENT_TIMESTAMP WHERE entry_key = ?",
        )
        .bind(entryKey)
        .run();
    }
  }

  const countRow = await db
    .prepare("SELECT upvote_count FROM votes_entries WHERE entry_key = ?")
    .bind(entryKey)
    .first<{ upvote_count: number }>();

  const votedRow = await db
    .prepare("SELECT 1 AS voted FROM votes_by_client WHERE entry_key = ? AND client_id = ? LIMIT 1")
    .bind(entryKey, clientId)
    .first<{ voted: number }>();

  return {
    count: Number(countRow?.upvote_count ?? 0),
    voted: Boolean(votedRow?.voted),
  };
}
