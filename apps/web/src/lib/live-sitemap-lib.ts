import { isPublishedJob } from "@/lib/jobs-lib";
import { sitemapUrlItem } from "@/lib/sitemap-url-item-lib";

type SitemapJob = {
  slug: string;
  status?: string;
  expiresAt?: string;
  postedAt?: string;
};

type SitemapBrief = {
  number: number;
  status: string;
  period_through: string;
};

export function renderLiveSitemap(
  siteUrl: string,
  jobs: SitemapJob[],
  briefs: SitemapBrief[],
  now = Date.now(),
) {
  const rows = [
    ...jobs
      .filter((job) => isPublishedJob(job, now))
      .map((job) =>
        sitemapUrlItem({
          siteUrl,
          pathname: `/jobs/${encodeURIComponent(job.slug)}`,
          priority: "0.6",
          changefreq: "daily",
          lastmod: job.postedAt,
        }),
      ),
    ...briefs
      .filter((issue) => issue.status === "approved" || issue.status === "sent")
      .map((issue) =>
        sitemapUrlItem({
          siteUrl,
          pathname: `/brief/${issue.number}`,
          priority: "0.5",
          changefreq: "monthly",
          lastmod: issue.period_through,
        }),
      ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`;
}
