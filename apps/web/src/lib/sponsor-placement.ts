import { useEffect, useRef, useState, type RefObject } from "react";
import { trackEvent } from "@/lib/analytics";
import { startMcpSponsorRefresh } from "@/lib/mcp-sponsor-client";
import type { McpSponsor, SponsorPlacement } from "@/lib/mcp-sponsor-lib";

/**
 * The current settled booking when it is for this entry, else null. Read on the
 * client from the same endpoint as the /mcp card, so a cached page never keeps
 * the label past the booking's end. Ranking and ordering never read it.
 */
export function useEntrySponsor(category: string, slug: string): McpSponsor | null {
  const [sponsor, setSponsor] = useState<McpSponsor | null>(null);

  useEffect(() => {
    if (category !== "mcp") return;
    return startMcpSponsorRefresh(setSponsor);
  }, [category]);

  return sponsor && sponsor.target === `${category}:${slug}` ? sponsor : null;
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
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element, campaign, placement]);
}

export function trackSponsorClick(campaign: string, placement: SponsorPlacement) {
  trackEvent("sponsorship_outbound_click", { campaign, placement });
}
