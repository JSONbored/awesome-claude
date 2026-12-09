import { buildWeeklyBrief } from "@heyclaude/registry/weekly-brief";

import { upsertBriefDraft } from "@/lib/brief-issues.server";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { getDirectoryEntries } from "@/lib/content.server";
import {
  INDEXNOW_CHANGE_WINDOW_MS,
  isWithinIndexNowChangeWindow,
} from "@/lib/indexnow-change-window-lib";
import { getJobs, toPublicJobListing } from "@/lib/jobs";
import { isPublishedJob } from "@/lib/jobs-lib";
import { siteConfig } from "@/lib/site";
import { refreshSourceRepoSignalsForEntries } from "@/lib/source-repo-signals.server";

// The site's registry-wide scheduled jobs: source-repo signals, the IndexNow push and the Weekly Brief draft. Each
// parses the 3 MB directory index, which a Worker on Workers Free (10 ms of CPU an invocation) cannot do, so they run
// in GitHub Actions (.github/workflows/scheduled-jobs.yml, apps/web/scripts/scheduled-job.ts) against D1 over its
// REST API. The brief preview and send stay on the Worker's crons (lib/brief-send.server.ts).

const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const INDEXNOW_KEY = "48486ebc7ddc47af875118345161ae70";
const INDEXNOW_MAX_URLS = 1000; // IndexNow per-request cap

/** Hostname of a URL, or null if it can't be parsed. */
function urlHost(value: string): string | null {
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

/** Refresh the GitHub stars/forks/updated-at cached in D1 for every entry's source repository. */
export async function runSourceRepoSignalsRefresh() {
  const entries = await getDirectoryEntries();
  const result = await refreshSourceRepoSignalsForEntries(entries);
  console.log("[source-repo-signals] refresh complete", result);
  return result;
}

/**
 * Submit the entry URLs added or updated in the last ~26 h to IndexNow (Bing, Yandex, Seznam, Naver), never the whole
 * sitemap: resubmitting unchanged URLs gives no benefit and reads as spam. Production host only; INDEXNOW_DISABLED=1
 * turns it off.
 */
export async function runIndexNowSubmission(
  options: { now?: number; fetcher?: typeof fetch } = {},
) {
  const siteUrl = siteConfig.url.replace(/\/$/, "");
  const host = new URL(siteUrl).host;
  if (host !== "heyclau.de") {
    console.log("[indexnow] skipped: non-production host", host);
    return { submitted: 0, status: null };
  }
  if (getEnvString("INDEXNOW_DISABLED") === "1") {
    console.log("[indexnow] skipped: disabled via INDEXNOW_DISABLED");
    return { submitted: 0, status: null };
  }

  const now = options.now ?? Date.now();
  const entries = await getDirectoryEntries();
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const entry of entries) {
    const stamp = Date.parse(entry.contentUpdatedAt ?? entry.dateAdded ?? "");
    if (!isWithinIndexNowChangeWindow(stamp, now, INDEXNOW_CHANGE_WINDOW_MS)) continue;

    // IndexNow rejects a batch if any URL's host differs from the submitted `host`, so only trust canonicalUrl
    // when it's HTTPS AND same-host; otherwise build a safe same-host URL.
    const canonical = entry.canonicalUrl ?? "";
    const canonicalHost = canonical.startsWith("https://") ? urlHost(canonical) : null;
    const url =
      canonicalHost === host ? canonical : `${siteUrl}/entry/${entry.category}/${entry.slug}`;
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }

  if (!urls.length) {
    console.log("[indexnow] skipped: no URLs changed in the change window");
    return { submitted: 0, status: null };
  }

  const batch = urls.slice(0, INDEXNOW_MAX_URLS);
  const response = await (options.fetcher ?? fetch)(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host,
      key: INDEXNOW_KEY,
      keyLocation: `${siteUrl}/${INDEXNOW_KEY}.txt`,
      urlList: batch,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  console.log(
    `[indexnow] submitted ${batch.length} changed url(s)${
      urls.length > batch.length ? ` (capped from ${urls.length})` : ""
    } → HTTP ${response.status}`,
  );
  return { submitted: batch.length, status: response.status };
}

/** Generate and persist the next Weekly Brief draft (Fridays). Its preview email goes out from the Worker. */
export async function runBriefDraftGeneration(options: { now?: Date } = {}) {
  const now = options.now ?? new Date();
  const generatedAt = now.toISOString();
  const [entries, activeJobs] = await Promise.all([getDirectoryEntries(), getJobs()]);
  const brief = buildWeeklyBrief(entries as Parameters<typeof buildWeeklyBrief>[0], {
    generatedAt,
    days: 7,
    siteUrl: siteConfig.url,
  });
  const jobs = activeJobs
    .filter(
      (job) =>
        job.source === "curated" && job.tier === "free" && isPublishedJob(job, now.getTime()),
    )
    .slice(0, 3)
    .map((job) => ({
      title: `${job.title} at ${job.company}`,
      url: toPublicJobListing(job, siteConfig.url).webUrl,
      description: job.location,
      category: "jobs",
    }));
  const periodThrough = brief.period?.through ?? generatedAt.slice(0, 10);
  const wrote = await upsertBriefDraft({
    slug: `weekly-brief-${periodThrough}`,
    periodThrough,
    payload: { ...brief, sections: { ...brief.sections, jobs } },
    generatedAt,
  });
  console.log(
    wrote
      ? "[brief-generate] draft persisted"
      : "[brief-generate] draft skipped (already exists or D1 unavailable)",
    { periodThrough, newEntries: brief.summary?.newEntryCount },
  );
  return { wrote, periodThrough };
}
