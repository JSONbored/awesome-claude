import { createFileRoute } from "@tanstack/react-router";
import { listPublishedBriefs } from "@/lib/brief-issues.server";
import { getJobs } from "@/lib/jobs";
import { renderLiveSitemap } from "@/lib/live-sitemap-lib";
import { applySecurityHeaders } from "@/lib/security-headers";
import { siteConfig } from "@/lib/site";

export const Route = createFileRoute("/sitemap-live.xml")({
  server: {
    handlers: {
      GET: async () => {
        const [jobs, briefs] = await Promise.all([getJobs(), listPublishedBriefs(100)]);
        return new Response(renderLiveSitemap(siteConfig.url, jobs, briefs), {
          headers: applySecurityHeaders(
            new Headers({
              "content-type": "application/xml; charset=utf-8",
              "cache-control": "no-store",
            }),
          ),
        });
      },
    },
  },
});
