import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Heart, Megaphone } from "lucide-react";
import { GithubIcon } from "@/components/integration-marks";
import { SponsorshipContact } from "@/components/sponsorship-contact";
import { absoluteUrl } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { trackEvent } from "@/lib/analytics";

const title = "Support HeyClaude";
const description =
  "Support directory maintenance through GitHub Sponsors or reach developers with a labeled placement.";

export const Route = createFileRoute("/sponsor")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: absoluteUrl("/sponsor") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/sponsor") }],
  }),
  component: SupportPage,
});

function SupportPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="eyebrow">Community</div>
      <h1 className="h-display-1 mt-3 text-ink">{title}</h1>
      <p className="mt-4 max-w-2xl text-pretty leading-7 text-ink-muted sm:text-lg">
        Tools change quickly. Your support helps us check submissions, keep setup instructions
        current and maintain free access to the directory.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="flex flex-col items-start rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <Heart aria-hidden className="size-6 text-ink" />
          <h2 className="mt-5 font-display text-2xl font-semibold text-ink">
            Support the maintainer
          </h2>
          <p className="mt-2 mb-6 leading-6 text-ink-muted">
            If HeyClaude helped you find a tool or get it working, you can sponsor @JSONbored
            directly on GitHub.
          </p>
          <a
            href="https://github.com/sponsors/JSONbored"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackEvent("sponsor_github_click")}
            className="mt-auto inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            <GithubIcon className="size-4" /> GitHub Sponsors{" "}
            <ArrowUpRight aria-hidden className="size-4" />
          </a>
        </section>
        <section className="flex flex-col items-start rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <Megaphone aria-hidden className="size-6 text-ink" />
          <h2 className="mt-5 font-display text-2xl font-semibold text-ink">
            Sponsor as a company
          </h2>
          <p className="mt-2 mb-6 leading-6 text-ink-muted">
            Reach developers through a clearly labeled placement in the MCP directory, Weekly Brief
            and GitHub README.
          </p>
          <Link
            to="/advertise"
            className="mt-auto inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink hover:opacity-90"
          >
            Explore placements <ArrowRight aria-hidden className="size-4" />
          </Link>
        </section>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-5">
        <p className="max-w-lg text-sm leading-6 text-ink-muted">
          Standard listings are free. Sponsorship never changes acceptance, organic ranking or trust
          badges.
        </p>
        <SponsorshipContact topic="sponsorship" />
      </div>
      <section className="mt-10 border-t border-border pt-7">
        <h2 className="font-display text-xl font-semibold text-ink">Help improve the directory</h2>
        <p className="mt-2 text-ink-muted">
          Thank you to everyone who shares a workflow, reports a broken link or checks a setup step.
        </p>
        <div className="mt-3 flex flex-wrap gap-x-6 text-sm font-medium text-ink">
          <Link
            to="/contributors"
            className="inline-flex min-h-11 items-center gap-1 hover:underline"
          >
            Meet the contributors <ArrowRight aria-hidden className="size-4" />
          </Link>
          <Link to="/submit" className="inline-flex min-h-11 items-center gap-1 hover:underline">
            Submit a resource <ArrowRight aria-hidden className="size-4" />
          </Link>
          <a
            href={siteConfig.githubUrl + "/discussions"}
            className="inline-flex min-h-11 items-center gap-1 hover:underline"
          >
            Join the discussion <ArrowUpRight aria-hidden className="size-4" />
          </a>
        </div>
      </section>
    </div>
  );
}
