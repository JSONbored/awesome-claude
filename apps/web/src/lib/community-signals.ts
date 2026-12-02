/**
 * Community signals surface.
 *
 * Pure normalization helpers live in `community-signals-lib.ts`. This module
 * re-exports that surface and keeps async D1 query helpers here so existing
 * `@/lib/community-signals` imports stay unchanged.
 */
export type {
  CommunitySignalCounts,
  CommunitySignalTarget,
  CommunitySignalType,
  CommunityTargetKind,
} from "@/lib/community-signals-lib";
export {
  COMMUNITY_SIGNAL_TYPES,
  COMMUNITY_TARGET_KINDS,
  ZERO_COMMUNITY_SIGNAL_COUNTS,
  communitySignalTargetId,
  entryCommunityTarget,
  getFallbackCommunitySignalCounts,
  isExpectedUnavailableCommunitySignalError,
  normalizeCommunityClientId,
  normalizeCommunitySignalTarget,
  normalizeCommunitySignalType,
  normalizeCommunityTargetKey,
  normalizeCommunityTargetKind,
} from "@/lib/community-signals-lib";

import { lastGood, rememberGood } from "@/lib/last-good";
import { getSiteDb, type D1DatabaseLike } from "@/lib/db";
import { chunk, D1_WHOLE_TABLE_KEY_THRESHOLD, targetPairConditions } from "@/lib/d1-batch";
import {
  COMMUNITY_SIGNAL_TYPES,
  ZERO_COMMUNITY_SIGNAL_COUNTS,
  type CommunitySignalTarget,
  type CommunitySignalType,
  type CommunityTargetKind,
  communitySignalTargetId,
  getFallbackCommunitySignalCounts,
  isExpectedUnavailableCommunitySignalError,
} from "@/lib/community-signals-lib";

type SignalRow = {
  target_kind: CommunityTargetKind;
  target_key: string;
  signal_type: CommunitySignalType;
  count: number;
};

export async function queryCommunitySignalCounts(
  db: D1DatabaseLike,
  targets: CommunitySignalTarget[],
) {
  const uniqueTargets = [
    ...new Map(targets.map((target) => [communitySignalTargetId(target), target])).values(),
  ];
  const counts = getFallbackCommunitySignalCounts(uniqueTargets);
  if (!uniqueTargets.length) return counts;

  if (uniqueTargets.length > D1_WHOLE_TABLE_KEY_THRESHOLD) {
    const wanted = new Set(
      uniqueTargets.map((target) => `${target.targetKind}\u0000${target.targetKey}`),
    );
    const { results } = await db
      .prepare(
        `SELECT target_kind, target_key, signal_type, COUNT(*) AS count
         FROM community_signals
         GROUP BY target_kind, target_key, signal_type`,
      )
      .bind()
      .all<SignalRow>();
    for (const row of results || []) {
      if (!wanted.has(`${row.target_kind}\u0000${row.target_key}`)) continue;
      if (!COMMUNITY_SIGNAL_TYPES.includes(row.signal_type)) continue;
      const key = row.target_key;
      counts[key] = counts[key] || { ...ZERO_COMMUNITY_SIGNAL_COUNTS };
      counts[key][row.signal_type] = Number(row.count) || 0;
    }
    // One kept answer for the whole read: a key apiece would churn the bounded store on every registry-wide read.
    rememberGood("community-signals:table", counts);
    return counts;
  }

  for (const batch of chunk(uniqueTargets)) {
    const where = targetPairConditions(batch.length, "target_kind", "target_key");
    const values = batch.flatMap((target) => [target.targetKind, target.targetKey]);
    const { results } = await db
      .prepare(
        `SELECT target_kind, target_key, signal_type, COUNT(*) AS count
         FROM community_signals
         WHERE ${where}
         GROUP BY target_kind, target_key, signal_type`,
      )
      .bind(...values)
      .all<SignalRow>();

    for (const row of results || []) {
      if (!COMMUNITY_SIGNAL_TYPES.includes(row.signal_type)) continue;
      const key = row.target_key;
      counts[key] = counts[key] || { ...ZERO_COMMUNITY_SIGNAL_COUNTS };
      counts[key][row.signal_type] = Number(row.count) || 0;
    }
  }

  for (const target of uniqueTargets) {
    const id = communitySignalTargetId(target);
    rememberGood(`community-signals:${id}`, counts[id]);
  }
  return counts;
}

/** Each target's last counts read from D1 in this isolate, or zeros: what a reader shows while D1 refuses. */
export function lastGoodCommunitySignalCounts(targets: CommunitySignalTarget[]) {
  const counts = getFallbackCommunitySignalCounts(targets);
  const table = lastGood<typeof counts>("community-signals:table");
  for (const target of targets) {
    const id = communitySignalTargetId(target);
    const kept = lastGood<(typeof counts)[string]>(`community-signals:${id}`) ?? table?.[id];
    if (kept) counts[id] = kept;
  }
  return counts;
}

export async function safeCommunitySignalCounts(targets: CommunitySignalTarget[]) {
  try {
    const db = getSiteDb();
    if (!db) {
      return {
        available: false,
        counts: getFallbackCommunitySignalCounts(targets),
      };
    }
    return {
      available: true,
      counts: await queryCommunitySignalCounts(db, targets),
    };
  } catch (error) {
    if (!isExpectedUnavailableCommunitySignalError(error)) {
      console.warn("[community-signals] failed to read counts", error);
    }
    return {
      available: false,
      counts: lastGoodCommunitySignalCounts(targets),
    };
  }
}
