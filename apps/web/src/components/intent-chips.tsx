import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Rocket, ShieldCheck, Database, Zap, Wrench } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import {
  homeIntentBrowseSearch,
  homeIntentSelectAnalyticsData,
  homeIntentSelectAnalyticsEvent,
} from "@/lib/home-page-cta-events";

export type Intent = {
  id: string;
  label: string;
  Icon: React.ElementType;
};

export const INTENTS: Intent[] = [
  {
    id: "ship-faster",
    label: "Ship faster",
    Icon: Rocket,
  },
  {
    id: "review-safely",
    label: "Review safely",
    Icon: ShieldCheck,
  },
  {
    id: "connect-data",
    label: "Connect data",
    Icon: Database,
  },
  {
    id: "automate",
    label: "Automate",
    Icon: Zap,
  },
  {
    id: "harden-agents",
    label: "Harden agents",
    Icon: Wrench,
  },
];

/**
 * One suggestion in the home hero. A phone gets a full-height tile, so the set
 * reads as a tidy grid with thumb-sized targets; from the small breakpoint up it
 * is a pill in a row.
 */
export const HERO_CHIP =
  "group inline-flex h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-ink transition-colors duration-200 ease-out hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-7 sm:gap-1.5 sm:whitespace-nowrap sm:rounded-full sm:px-2.5 sm:text-xs sm:text-ink-muted sm:hover:text-ink";

/** The icon inside a hero chip. */
export const HERO_CHIP_ICON =
  "h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-ink sm:h-3 sm:w-3";

/** A set of those chips: two equal columns on a phone, one wrapping row above it. */
export const HERO_CHIP_ROW = "grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-1.5";

export function IntentChips({
  className,
  children,
  "aria-labelledby": labelledBy,
}: {
  className?: string;
  /** Further chips to close the set, such as one that evens out the phone grid. */
  children?: React.ReactNode;
  "aria-labelledby"?: string;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className={className}>
      {INTENTS.map((i) => {
        const Icon = i.Icon;
        const search = homeIntentBrowseSearch(i.id);
        if (!search) return null;
        return (
          <Link
            key={i.id}
            to="/browse"
            search={search}
            onClick={() =>
              trackEvent(
                homeIntentSelectAnalyticsEvent(),
                homeIntentSelectAnalyticsData(
                  i.id,
                  Boolean(search.q),
                  Boolean(search.category),
                  Boolean(search.trust),
                ),
              )
            }
            className={HERO_CHIP}
          >
            <Icon className={HERO_CHIP_ICON} aria-hidden />
            <span className="truncate">{i.label}</span>
          </Link>
        );
      })}
      {children}
    </div>
  );
}
