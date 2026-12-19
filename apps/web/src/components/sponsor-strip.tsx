import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Heart } from "lucide-react";
import type { ActiveSponsor, SponsorPlacement } from "@/lib/sponsor-lib";
import { trackSponsorClick, useSponsorImpression, useSponsors } from "@/lib/sponsor-placement";
import { cn } from "@/lib/utils";

/**
 * The sponsor's wordmark, drawn in the page's ink in both themes, or its name
 * set in display type when it supplied none.
 */
function SponsorLogo({ sponsor, className }: { sponsor: ActiveSponsor; className?: string }) {
  return sponsor.logo ? (
    <img
      src={sponsor.logo}
      alt={sponsor.name}
      height={24}
      loading="lazy"
      decoding="async"
      className={cn("sponsor-logo h-6 w-auto max-w-full", className)}
    />
  ) : (
    <span
      className={cn(
        "block h-6 truncate font-display text-[17px] font-semibold leading-6 tracking-tight text-ink",
        className,
      )}
    >
      {sponsor.name}
    </span>
  );
}

function SponsorsLabel() {
  return (
    <p className="eyebrow flex shrink-0 items-center gap-1.5">
      <Heart aria-hidden className="size-3 fill-current text-[oklch(0.68_0.2_20)]" />
      Sponsors
    </p>
  );
}

function BecomeSponsorLink({ className }: { className?: string }) {
  return (
    <Link
      to="/advertise"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-ink-subtle transition-colors hover:text-ink",
        className,
      )}
    >
      Become a sponsor <ArrowRight aria-hidden className="size-3" />
    </Link>
  );
}

function SponsorLink({
  sponsor,
  placement,
  className,
  title,
  children,
}: {
  sponsor: ActiveSponsor;
  placement: SponsorPlacement;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  useSponsorImpression(link, sponsor.campaign, placement);

  return (
    <a
      ref={link}
      href={sponsor.href}
      rel="sponsored"
      title={title}
      onClick={() => trackSponsorClick(sponsor.campaign, placement)}
      className={className}
    >
      {children}
    </a>
  );
}

/**
 * The sponsors in the site footer, above its link columns: four across with a
 * line of copy each from the medium breakpoint, wordmarks alone two by two on
 * a phone. Renders nothing while no spot is taken.
 */
export function SponsorBand() {
  const sponsors = useSponsors();
  if (sponsors.length === 0) return null;

  return (
    <aside aria-label="Sponsors" className="border-b border-border">
      <div className="mx-auto max-w-page px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <SponsorsLabel />
          <BecomeSponsorLink />
        </div>
        <ul className="mt-4 grid grid-cols-2 items-start gap-x-6 gap-y-4 sm:mt-5 sm:gap-y-6 md:grid-cols-4">
          {sponsors.map((sponsor) => (
            <li key={sponsor.campaign} className="min-w-0">
              <SponsorLink sponsor={sponsor} placement="footer" className="group block">
                <SponsorLogo sponsor={sponsor} />
                <span className="mt-2 hidden max-w-72 text-pretty text-xs leading-[1.5] text-ink-muted sm:block">
                  {sponsor.description}
                </span>
              </SponsorLink>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

/**
 * The sponsors as one quiet line of wordmarks under a page's header. A phone
 * gets the label and a two-by-two grid, so all four stay visible without a
 * sideways scroll. `bleed` rules the line off across the full page width.
 */
export function SponsorLine({ className, bleed }: { className?: string; bleed?: boolean }) {
  const sponsors = useSponsors();
  if (sponsors.length === 0) return null;

  const line = (
    <aside
      aria-label="Sponsors"
      className={cn("flex flex-wrap items-center gap-x-8 gap-y-3", className)}
    >
      <SponsorsLabel />
      <ul className="grid basis-full grid-cols-2 items-center gap-x-6 gap-y-3 sm:flex sm:flex-1 sm:basis-auto sm:flex-wrap sm:gap-x-9">
        {sponsors.map((sponsor) => (
          <li key={sponsor.campaign} className="min-w-0">
            <SponsorLink
              sponsor={sponsor}
              placement="page"
              title={sponsor.description}
              className="group block w-fit"
            >
              <SponsorLogo sponsor={sponsor} className="h-5" />
            </SponsorLink>
          </li>
        ))}
      </ul>
      <BecomeSponsorLink className="hidden md:inline-flex" />
    </aside>
  );
  return bleed ? <div className="border-b border-border">{line}</div> : line;
}

/**
 * The sponsors as a card for the unused column beside a page header or in an
 * entry's rail: wordmark with its line of copy, one row each. `stacked` puts
 * the copy under the wordmark for a narrow rail.
 */
export function SponsorRail({ className, compact }: { className?: string; compact?: boolean }) {
  const sponsors = useSponsors();
  if (sponsors.length === 0) return null;

  return (
    <aside
      aria-label="Sponsors"
      className={cn("overflow-hidden rounded-xl border border-border bg-surface", className)}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <SponsorsLabel />
        <BecomeSponsorLink />
      </div>
      {compact ? (
        // Logos alone, two to a row, for a narrow column that stays in view.
        <ul
          className={cn(
            "grid",
            sponsors.length > 1 &&
              "grid-cols-2 [&>li:nth-child(n+3)]:border-t [&>li:nth-child(odd)]:border-r [&>li]:border-border",
          )}
        >
          {sponsors.map((sponsor) => (
            <li key={sponsor.campaign}>
              <SponsorLink
                sponsor={sponsor}
                placement="page"
                title={sponsor.description}
                className="group flex h-12 items-center justify-center px-3 transition-colors hover:bg-surface-2"
              >
                <SponsorLogo sponsor={sponsor} className="h-4" />
              </SponsorLink>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-border">
          {sponsors.map((sponsor) => (
            <li key={sponsor.campaign}>
              <SponsorLink
                sponsor={sponsor}
                placement="page"
                className="group flex items-center gap-5 px-4 py-3.5 transition-colors hover:bg-surface-2"
              >
                <span className="w-28 shrink-0">
                  <SponsorLogo sponsor={sponsor} className="h-5" />
                </span>
                <span className="min-w-0 text-pretty text-xs leading-[1.5] text-ink-muted">
                  {sponsor.description}
                </span>
              </SponsorLink>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/**
 * The grid cell of a sponsor's own listing pinned above a ranked list. It
 * counts the view for the sponsor's recap; the card inside carries the label.
 */
export function SponsoredListing({
  campaign,
  children,
}: {
  campaign: string;
  children: React.ReactNode;
}) {
  const cell = useRef<HTMLDivElement>(null);
  useSponsorImpression(cell, campaign, "listing");

  return (
    <div ref={cell} className="grid">
      {children}
    </div>
  );
}
