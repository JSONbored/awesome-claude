import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { trackEvent } from "@/lib/analytics";
import { NO_SPONSORS, startSponsorRefresh } from "@/lib/sponsor-client";
import { readEntryCards } from "@/lib/directory-navigation";
import {
  sponsorEntryRefs,
  sponsorOfEntry,
  type ActiveSponsor,
  type SponsorPlacement,
} from "@/lib/sponsor-lib";
import type { Entry } from "@/types/registry";

// One refresh loop for the page, however many placements read it.
let current = NO_SPONSORS;
let answered = false;
let stopRefresh: (() => void) | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    stopRefresh = startSponsorRefresh((sponsors) => {
      current = sponsors;
      answered = true;
      for (const notify of listeners) notify();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stopRefresh?.();
    stopRefresh = undefined;
    current = NO_SPONSORS;
    answered = false;
  };
}

/**
 * The settled bookings running now, read on the client so a cached page never
 * keeps a placement past its end. Ranking and ordering never read it.
 */
export function useSponsors(): ActiveSponsor[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => NO_SPONSORS,
  );
}

/**
 * How many spots are taken right now, or null until the first answer arrives,
 * so a page never states a count it has not read.
 */
export function useSponsorSpotsTaken(): number | null {
  const sponsors = useSponsors();
  const ready = useSyncExternalStore(
    subscribe,
    () => answered,
    () => false,
  );
  return ready ? sponsors.length : null;
}

/** The current sponsor that links this entry as one of its own, else null. */
export function useEntrySponsor(category: string, slug: string): ActiveSponsor | null {
  return sponsorOfEntry(useSponsors(), category, slug);
}

export type SponsoredEntry = { entry: Entry; campaign: string };

/**
 * The current sponsors' own listings in one category, as cards to pin above
 * its ranked list. A card the page already holds is reused; any other is read
 * from its published entry document, and one that fails to load is left out.
 */
export function useSponsoredEntries(category: string, loaded: readonly Entry[]): SponsoredEntry[] {
  const sponsors = useSponsors();
  const refs = useMemo(() => sponsorEntryRefs(sponsors, category), [sponsors, category]);
  const [fetched, setFetched] = useState<Record<string, Entry>>({});

  const held = useMemo(
    () => new Map(loaded.map((entry) => [`${entry.category}/${entry.slug}`, entry])),
    [loaded],
  );
  const missing = refs.map(({ ref }) => ref).filter((ref) => !held.has(ref) && !fetched[ref]);
  const missingKey = missing.join(" ");

  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    for (const ref of missingKey.split(" ")) {
      void readEntryCards([ref]).then((cards) => {
        const card = cards?.[0];
        if (!cancelled && card) setFetched((known) => ({ ...known, [ref]: card }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [missingKey]);

  return useMemo(
    () =>
      refs.flatMap(({ ref, campaign }) => {
        const entry = held.get(ref) ?? fetched[ref];
        return entry ? [{ entry, campaign }] : [];
      }),
    [refs, held, fetched],
  );
}

/** Count one impression per campaign once half of the placement is visible in a visible tab. */
export function useSponsorImpression(
  element: RefObject<HTMLElement | null>,
  campaign: string | undefined,
  placement: SponsorPlacement,
) {
  const viewedCampaigns = useRef(new Set<string>());

  useEffect(() => {
    if (!campaign || !element.current || typeof IntersectionObserver === "undefined") return;
    if (viewedCampaigns.current.has(campaign)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== "visible") return;
        if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5))
          return;
        if (viewedCampaigns.current.has(campaign)) return;
        viewedCampaigns.current.add(campaign);
        trackEvent("sponsorship_impression", { campaign, placement });
        observer.disconnect();
      },
      { threshold: 0.5 },
    );
    const target = element.current;
    // A background tab may already have crossed the threshold when it becomes visible.
    const recheck = () => {
      observer.disconnect();
      if (document.visibilityState === "visible" && !viewedCampaigns.current.has(campaign))
        observer.observe(target);
    };
    recheck();
    document.addEventListener("visibilitychange", recheck);
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      observer.disconnect();
    };
  }, [element, campaign, placement]);
}

export function trackSponsorClick(campaign: string, placement: SponsorPlacement) {
  trackEvent("sponsorship_outbound_click", { campaign, placement });
}
