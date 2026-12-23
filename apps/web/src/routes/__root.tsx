import type { ErrorComponentProps } from "@tanstack/react-router";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { ThemeProvider } from "@/lib/theme";
import { CompareProvider, useCompare } from "@/lib/compare";
import { loadPart } from "@/lib/load-part";
import { WatchProvider } from "@/lib/watch";
import { RecentsProvider } from "@/lib/recents";
import { TopBar, Footer } from "@/components/app-shell";
import { BackToTop } from "@/components/back-to-top";
import { Toaster } from "@/components/ui/sonner";
import { ShortcutsProvider } from "@/components/shortcuts-dialog";
import { SkipLink } from "@/components/skip-link";
import { RouteProgress } from "@/components/route-progress";
import { WebMcpProvider } from "@/components/webmcp-provider";
import { UmamiTracker } from "@/components/umami-tracker";
import { siteConfig } from "@/lib/site";
import { absoluteUrl } from "@/lib/seo";
import { stringifyJsonLd } from "@/lib/json-ld";
import { trackEvent } from "@/lib/analytics";
import {
  appErrorChromeAnalyticsData,
  appErrorChromeAnalyticsEvent,
  appErrorChromeDestination,
  appNotFoundEgressAnalyticsData,
  appNotFoundEgressAnalyticsEvent,
  appNotFoundEgressDestination,
} from "@/lib/app-error-cta-events";
import { twitterHandleFrom } from "@/lib/twitter-handle-lib";
import { buildOrganizationJsonLd, buildWebsiteJsonLd } from "@heyclaude/registry/seo";

const twitterHandle = twitterHandleFrom(siteConfig.twitterUrl);

// Sitewide default OG/Twitter card. Routes that render a page-specific card override og:image.
const defaultOgImage = absoluteUrl("/og-image.png");

function NotFoundComponent() {
  const browseDestination = appNotFoundEgressDestination("browse");
  const homeDestination = appNotFoundEgressDestination("home");

  return (
    // Rendered inside RootComponent's <main>, which already has the TopBar and Footer.
    <div className="flex min-h-[60vh] flex-col">
      <div className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="max-w-md text-center">
          <div className="eyebrow">404 · Not found</div>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-ink">
            That resource isn't in the registry.
          </h1>
          <p className="mt-3 text-sm text-ink-muted">
            It might have been moved, renamed, or never indexed. Try searching the directory.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            {browseDestination ? (
              <Link
                to={browseDestination.to}
                className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
                onClick={() =>
                  trackEvent(
                    appNotFoundEgressAnalyticsEvent(),
                    appNotFoundEgressAnalyticsData("browse"),
                  )
                }
              >
                Browse directory
              </Link>
            ) : null}
            {homeDestination ? (
              <Link
                to={homeDestination.to}
                className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"
                onClick={() =>
                  trackEvent(
                    appNotFoundEgressAnalyticsEvent(),
                    appNotFoundEgressAnalyticsData("home"),
                  )
                }
              >
                Home
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error: thrown, reset }: ErrorComponentProps) {
  // The router hands an error component whatever was thrown (`unknown`); the component reads an Error.
  const error = thrown instanceof Error ? thrown : new Error(String(thrown));
  console.error(error);
  const router = useRouter();
  const homeDestination = appErrorChromeDestination("home");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <div className="eyebrow text-trust-blocked">Something broke</div>
        <h1 className="mt-2 h-display-2 text-ink text-balance">This page didn't load</h1>
        <p className="mt-2 text-sm text-ink-muted">Try refreshing — your filters are preserved.</p>
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={() => {
              trackEvent(appErrorChromeAnalyticsEvent(), appErrorChromeAnalyticsData("retry"));
              router.invalidate();
              reset();
            }}
            className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            Try again
          </button>
          {homeDestination ? (
            <Link
              to={homeDestination.to}
              onClick={() =>
                trackEvent(appErrorChromeAnalyticsEvent(), appErrorChromeAnalyticsData("home"))
              }
              className="inline-flex h-9 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"
            >
              Go home
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "HeyClaude — directory for Claude Code, MCP, agents, skills & hooks" },
      {
        name: "description",
        content:
          "The decision layer for Claude Code and AI agent workflows. Search, compare, and inspect trust on MCP servers, skills, hooks, commands, agents, rules, and tools.",
      },
      { name: "theme-color", content: "#f7f5ef" },
      // Domain-ownership verification token (TalentApp). Public by design — it only
      // proves we control heyclau.de. Emitted site-wide so the homepage always carries it.
      {
        name: "talentapp:project_verification",
        content:
          "0f6d1d7b5f35d4b765b2c69292a4c093d9863f98fee4f1037146a764bc5c2411594e641056c97a399869769026667361d5bd18b9f035fc609d1be0cf90138d8f",
      },
      { property: "og:title", content: "HeyClaude — directory for Claude workflows" },
      {
        property: "og:description",
        content:
          "Search, compare, and inspect trust on Claude Code MCP servers, skills, hooks, commands, agents, and tools.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: siteConfig.name },
      { property: "og:locale", content: "en_US" },
      { property: "og:image", content: defaultOgImage },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: defaultOgImage },
      ...(twitterHandle
        ? [
            { name: "twitter:site", content: twitterHandle },
            { name: "twitter:creator", content: twitterHandle },
          ]
        : []),
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "alternate", type: "application/rss+xml", href: "/feed.xml", title: "HeyClaude" },
      { rel: "alternate", type: "application/atom+xml", href: "/atom.xml", title: "HeyClaude" },
      // Self-hosted fonts (public/fonts.css mirrors Google's exact woff2 + unicode-ranges),
      // so no third-party request. Preload the most-used latin display + body faces.
      { rel: "stylesheet", href: "/fonts.css" },
      {
        rel: "preload",
        href: "/fonts/space-grotesk-700-latin.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: "/fonts/dm-sans-400-latin.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: stringifyJsonLd(
          buildOrganizationJsonLd({
            siteUrl: siteConfig.url,
            name: siteConfig.name,
            githubUrl: siteConfig.githubUrl,
            twitterUrl: siteConfig.twitterUrl,
            discordUrl: siteConfig.discordUrl,
            logo: `${siteConfig.url}/apple-touch-icon.png`,
          }),
        ),
      },
      {
        type: "application/ld+json",
        children: stringifyJsonLd(
          buildWebsiteJsonLd({
            siteUrl: siteConfig.url,
            name: siteConfig.name,
            description: siteConfig.description,
          }),
        ),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

const loadComparison = () =>
  Promise.all([import("@/components/comparison-tray"), import("@/components/compare-drawer")]);

/** The tray and the drawer of a comparison, loaded once a visitor has chosen an entry. */
function Comparison() {
  const { items, open, setOpen } = useCompare();
  const chosen = items.length;
  const [parts, setParts] = React.useState<Awaited<ReturnType<typeof loadComparison>>>();
  React.useEffect(() => {
    if (parts || (!chosen && !open)) return;
    void loadPart(loadComparison).then((loaded) => {
      if (loaded) setParts(loaded);
      // So that the next click on a button that opens the drawer tries again.
      else setOpen(false);
    });
  }, [parts, chosen, open, setOpen]);
  if (!parts) return null;
  const [{ ComparisonTray }, { CompareDrawer }] = parts;
  return (
    <>
      <ComparisonTray />
      <CompareDrawer />
    </>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RecentsProvider>
          <WatchProvider>
            <CompareProvider>
              <ShortcutsProvider>
                <div className="flex min-h-screen flex-col bg-background">
                  <RouteProgress />
                  <SkipLink />
                  <TopBar />
                  <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
                    <Outlet />
                  </main>
                  <Footer />
                </div>
                <Comparison />
                <BackToTop />
                <WebMcpProvider />
                {siteConfig.umamiWebsiteId && (
                  <UmamiTracker
                    websiteId={siteConfig.umamiWebsiteId}
                    allowedHosts={siteConfig.umamiAllowedHosts}
                  />
                )}
                <Toaster
                  position="bottom-right"
                  mobileOffset={{ bottom: "16px" }}
                  richColors
                  closeButton
                />
              </ShortcutsProvider>
            </CompareProvider>
          </WatchProvider>
        </RecentsProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
