// Pure trending score for /api/registry/trending and the /trending page.
//
// Votes, usage reports and install/copy intent are unauthenticated and
// caller-controlled, so they never rank anything (see growth-ranking.ts). What
// remains is what no visitor can move: when the entry joined the directory,
// when its source repository last changed on GitHub, and how many developers star
// that repository. HeyClaude's own packages are left out so the board never
// promotes itself, and so is a project that its owner has archived.

export type TrendingMomentumInput = {
  dateAdded?: string | null;
  repoUpdatedAt?: string | null;
  stars?: number | null;
  productionVerified?: boolean;
  firstPartyPackage?: boolean;
  /** Its owner has archived the source repository. */
  archived?: boolean;
};

export type TrendingMomentumReason =
  | "added_this_week"
  | "added_this_month"
  | "added_recently"
  | "upstream_active_week"
  | "upstream_active_month"
  | "popular_source"
  | "production_verified";

export type TrendingMomentum = { score: number; reasons: TrendingMomentumReason[] };

const DAY_MS = 86_400_000;
/** Stars at which a source counts as widely used. */
export const POPULAR_SOURCE_STARS = 1000;

export const TRENDING_REASON_LABELS: Record<string, string> = {
  added_this_week: "Added this week",
  added_this_month: "Added this month",
  added_recently: "Added in the last 90 days",
  upstream_active_week: "Source repo updated this week",
  upstream_active_month: "Source repo updated this month",
  popular_source: "1k+ GitHub stars",
  production_verified: "Production verified",
  source_backed_fallback: "Popular, source-backed",
};

/** Short chip text for the strongest reason (reasons are ordered strongest first). */
export function trendingChipLabel(reasons: readonly string[] | undefined): string {
  const first = reasons?.[0] ?? "";
  if (first.startsWith("added_this")) return "New";
  if (first === "added_recently") return "Recent";
  if (first.startsWith("upstream_active")) return "Active";
  if (first === "popular_source") return "Popular";
  return "Listed";
}

export function trendingReasonLabel(reason: string): string {
  return TRENDING_REASON_LABELS[reason] ?? reason.replace(/_/g, " ");
}

function ageDays(value: string | null | undefined, nowMs: number): number | null {
  const time = Date.parse(String(value ?? ""));
  if (!Number.isFinite(time)) return null;
  return Math.max(0, (nowMs - time) / DAY_MS);
}

export function trendingMomentum(
  input: TrendingMomentumInput,
  nowMs: number = Date.now(),
): TrendingMomentum {
  if (input.firstPartyPackage || input.archived) return { score: 0, reasons: [] };
  const reasons: TrendingMomentumReason[] = [];
  let momentum = 0;

  const added = ageDays(input.dateAdded, nowMs);
  if (added !== null && added <= 7) {
    momentum += 40;
    reasons.push("added_this_week");
  } else if (added !== null && added <= 30) {
    momentum += 25;
    reasons.push("added_this_month");
  } else if (added !== null && added <= 90) {
    momentum += 10;
    reasons.push("added_recently");
  }

  const changed = ageDays(input.repoUpdatedAt, nowMs);
  if (changed !== null && changed <= 7) {
    momentum += 20;
    reasons.push("upstream_active_week");
  } else if (changed !== null && changed <= 30) {
    momentum += 12;
    reasons.push("upstream_active_month");
  }

  // Stars and verification only order entries that are moving; an old,
  // dormant repository is popular, not trending.
  if (momentum === 0) return { score: 0, reasons: [] };

  const stars = typeof input.stars === "number" && input.stars > 0 ? input.stars : 0;
  const starPoints = Math.min(30, Math.round(6 * Math.log10(stars + 1)));
  if (stars >= POPULAR_SOURCE_STARS) reasons.push("popular_source");
  const verifiedPoints = input.productionVerified ? 8 : 0;
  if (input.productionVerified) reasons.push("production_verified");

  return { score: momentum + starPoints + verifiedPoints, reasons };
}
