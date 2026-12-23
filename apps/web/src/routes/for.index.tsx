import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { PlatformIndexData } from "@/data/platform-pages";
import { PLATFORM_LABEL, type Platform } from "@/types/registry";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { trackEvent } from "@/lib/analytics";
import {
  platformIndexSelectAnalyticsData,
  platformIndexSelectAnalyticsEvent,
  platformIndexSelectDestination,
} from "@/lib/directory-hub-cta-events";
import { breadcrumbScript, itemListScript } from "@/lib/seo-jsonld";
import { absoluteUrl } from "@/lib/seo";

const PLATFORMS = Object.keys(PLATFORM_LABEL) as Platform[];

const loadPlatformIndex = createServerFn({ method: "GET" }).handler(async () => {
  const { platformIndexPage } = await import("@/data/platform-pages");
  return platformIndexPage();
});

export const Route = createFileRoute("/for/")({
  // The page does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadPlatformIndex(),
  head: () => {
    const url = absoluteUrl("/for");
    const title = "MCP servers, skills and rules for your app — HeyClaude";
    const description =
      "Pick Claude Code, Codex, Cursor, VS Code, Devin (Windsurf) or another app, and see each MCP server, skill, agent and rule that works with it.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
      // BreadcrumbList + ItemList for every /for/$platform link rendered below —
      // same platform set /platforms already emits (#5630).
      scripts: [
        breadcrumbScript([
          { name: "Directory", path: "/browse" },
          { name: "Platforms", path: "/for" },
        ]),
        itemListScript(
          PLATFORMS.map((id) => ({
            name: PLATFORM_LABEL[id],
            path: `/for/${id}`,
          })),
          { name: "Claude platforms" },
        ),
      ],
    };
  },
  component: PlatformsIndex,
});

function PlatformsIndex() {
  const { counts }: PlatformIndexData = Route.useLoaderData();
  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[{ label: "Directory", to: "/browse" }]}
        eyebrow={`${PLATFORMS.length} platforms`}
        title="What works with your app"
        description="Pick an app to see each MCP server, skill, agent and rule that works with it."
      />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PLATFORMS.map((p, rowIndex) => {
          const destination = platformIndexSelectDestination(p);
          if (!destination) return null;
          return (
            <Link
              key={p}
              to={destination.to}
              params={destination.params}
              onClick={() =>
                trackEvent(
                  platformIndexSelectAnalyticsEvent(),
                  platformIndexSelectAnalyticsData(p, counts[p] ?? 0, rowIndex, PLATFORMS.length),
                )
              }
              className="group flex items-center justify-between rounded-xl border border-border bg-surface p-4 hover:bg-surface-2"
            >
              <span className="font-display text-base font-semibold text-ink">
                {PLATFORM_LABEL[p]}
              </span>
              <span className="font-mono text-xs text-ink-subtle">{counts[p] ?? 0}</span>
            </Link>
          );
        })}
      </div>
    </PageContainer>
  );
}
