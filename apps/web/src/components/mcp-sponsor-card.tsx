import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import type { McpSponsor, McpSponsorResponse } from "@/lib/mcp-sponsor-lib";

const REFRESH_MS = 60_000;

export function McpSponsorCard() {
  const [sponsor, setSponsor] = useState<McpSponsor | null>(null);
  const card = useRef<HTMLElement>(null);
  const viewedCampaigns = useRef(new Set<string>());
  const campaign = sponsor?.campaign;

  useEffect(() => {
    if (!campaign || !card.current || typeof IntersectionObserver === "undefined") return;
    if (viewedCampaigns.current.has(campaign)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== "visible") return;
        if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5))
          return;
        if (viewedCampaigns.current.has(campaign)) return;
        viewedCampaigns.current.add(campaign);
        trackEvent("sponsorship_impression", { campaign, placement: "mcp" });
        observer.disconnect();
      },
      { threshold: 0.5 },
    );
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [campaign]);

  useEffect(() => {
    let request: AbortController | undefined;
    let timer: number | undefined;

    function clearPlacement() {
      request?.abort();
      window.clearTimeout(timer);
      setSponsor(null);
    }

    async function refresh() {
      clearPlacement();
      if (document.visibilityState === "hidden") return;

      const controller = new AbortController();
      request = controller;
      const requestedAt = performance.now();

      try {
        const response = await fetch("/api/mcp-sponsor", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;

        const { serverTime, sponsor: placement } = (await response.json()) as McpSponsorResponse;
        if (!placement || controller.signal.aborted) return;

        const remaining =
          Date.parse(placement.expiresAt) - serverTime - (performance.now() - requestedAt);
        if (!Number.isFinite(remaining) || remaining <= 0) return;

        setSponsor(placement);
        timer = window.setTimeout(
          remaining <= REFRESH_MS ? clearPlacement : () => void refresh(),
          Math.min(remaining, REFRESH_MS),
        );
      } catch {
        // The category remains usable if the independent placement request fails.
      }
    }

    const onVisibilityChange = () => void refresh();
    document.addEventListener("visibilitychange", onVisibilityChange);
    void refresh();
    return () => {
      request?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  if (!sponsor) return null;

  return (
    <aside
      ref={card}
      aria-label="Sponsored placement"
      className="mt-8 flex max-w-3xl flex-col items-start gap-4 rounded-xl border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="eyebrow text-ink-muted">Sponsored</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-ink">{sponsor.name}</h2>
        <p className="mt-1 text-sm text-ink-muted">{sponsor.description}</p>
      </div>
      <a
        href={sponsor.href}
        rel="sponsored"
        onClick={() =>
          trackEvent("sponsorship_outbound_click", { campaign: sponsor.campaign, placement: "mcp" })
        }
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-background hover:opacity-90"
      >
        Visit sponsor <ArrowUpRight aria-hidden className="h-4 w-4" />
      </a>
    </aside>
  );
}
