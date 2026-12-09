import { createFileRoute } from "@tanstack/react-router";
import { getRobotsPolicy, renderRobotsTxt } from "@/lib/robots-policy";
import { applySecurityHeaders } from "@/lib/security-headers";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: () => {
        const policy = getRobotsPolicy();
        const liveSitemap = new URL("/sitemap-live.xml", policy.sitemap).href;
        return new Response(renderRobotsTxt(policy, [liveSitemap]), {
          headers: applySecurityHeaders(
            new Headers({
              "content-type": "text/plain; charset=utf-8",
              "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
            }),
          ),
        });
      },
    },
  },
});
