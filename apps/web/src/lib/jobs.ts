/**
 * Job listing D1/IO layer built on top of pure helpers in `jobs-lib.ts`.
 *
 * The deterministic normalization/public-index layer lives in
 * `@/lib/jobs-lib` and is re-exported below so the public `@/lib/jobs`
 * surface is unchanged for routes and sibling modules.
 */
import { getSiteDb, type D1DatabaseLike } from "@/lib/db";
import { CURRENT_JOB_PLACEMENT_FOR_LISTING_SQL } from "@/lib/commercial-placement-sql";
import { validateJobPublicExposure } from "@heyclaude/registry/commercial";

import {
  isPublishedJob,
  mapJobListingRow,
  sortJobs,
  type JobListing,
  type JobListingRow,
} from "@/lib/jobs-lib";
import { lastGood, rememberGood } from "@/lib/last-good";

export {
  buildPublicJobsIndex,
  isImportedJob,
  jobSourceLabel,
  mapJobListingRow,
  normalizeJobLocation,
  sortJobs,
  toPublicJobListing,
  type JobListing,
  type JobListingRow,
  type JobSource,
  type JobSourceKind,
  type JobStatus,
  type JobTier,
  type PublicJobListing,
} from "@/lib/jobs-lib";

function getJobsDb(): D1DatabaseLike | null {
  return getSiteDb();
}

export async function queryActiveJobs(db: D1DatabaseLike): Promise<JobListing[]> {
  const { results } = await db
    .prepare(
      `SELECT
        slug,
        title,
        company_name,
        company_url,
        location_text,
        summary,
        description_md,
        employment_type,
        posted_at,
        compensation_summary,
        equity_summary,
        bonus_summary,
        benefits_json,
        responsibilities_json,
        requirements_json,
        apply_url,
        jobs_listings.tier,
        jobs_listings.status,
        source,
        source_kind,
        source_url,
        first_seen_at,
        last_checked_at,
        source_checked_at,
        stale_check_count,
        curation_note,
        placement.expires_at AS paid_placement_expires_at,
        claimed_employer,
        posted_by_email,
        CASE
          WHEN placement.expires_at IS NOT NULL AND (
            jobs_listings.expires_at IS NULL
            OR julianday(placement.expires_at) < julianday(jobs_listings.expires_at)
          ) THEN placement.expires_at
          ELSE jobs_listings.expires_at
        END AS expires_at,
        is_remote,
        is_worldwide
      FROM jobs_listings
      LEFT JOIN commercial_placements AS placement
        ON ${CURRENT_JOB_PLACEMENT_FOR_LISTING_SQL}
      WHERE jobs_listings.status = 'active'
        AND (jobs_listings.tier = 'free' OR placement.id IS NOT NULL)
        AND (
          jobs_listings.expires_at IS NULL
          OR datetime(jobs_listings.expires_at) > datetime('now')
        )
      ORDER BY
        CASE jobs_listings.tier
          WHEN 'sponsored' THEN 3
          WHEN 'featured' THEN 2
          ELSE 1
        END DESC,
        datetime(posted_at) DESC,
        datetime(jobs_listings.created_at) DESC`,
    )
    .bind()
    .all<JobListingRow>();

  return sortJobs(
    results
      .map((row) => mapJobListingRow(row))
      .filter((job) => {
        const report = validateJobPublicExposure(job as Record<string, unknown>);
        if (!report.ok) {
          console.warn("[jobs] active job failed public exposure gate", {
            slug: job.slug,
            errors: report.errors,
          });
        }
        return report.ok;
      }),
  );
}

export async function getJobs(): Promise<JobListing[]> {
  const db = getJobsDb();
  if (!db) return [];

  try {
    return rememberGood("jobs:active", await queryActiveJobs(db));
  } catch (error) {
    console.warn(
      "[jobs] failed to query active D1 jobs",
      error instanceof Error ? error.message : "unknown error",
    );
    const now = Date.now();
    return (lastGood<JobListing[]>("jobs:active") ?? []).filter(
      (job) => job.tier === "free" && isPublishedJob(job, now),
    );
  }
}

export async function getJobBySlug(slug: string): Promise<JobListing | null> {
  const jobs = await getJobs();
  return jobs.find((item) => item.slug === slug) ?? null;
}
