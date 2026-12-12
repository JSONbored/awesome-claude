import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { startMcpSponsorRefresh } from "@/lib/mcp-sponsor-client";
import type { McpSponsor } from "@/lib/mcp-sponsor-lib";
import { trackSponsorClick, useSponsorImpression } from "@/lib/sponsor-placement";

export function McpSponsorCard() {
  const [sponsor, setSponsor] = useState<McpSponsor | null>(null);
  const card = useRef<HTMLElement>(null);
  useSponsorImpression(card, sponsor?.campaign, "mcp");

  useEffect(() => startMcpSponsorRefresh(setSponsor), []);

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
        onClick={() => trackSponsorClick(sponsor.campaign, "mcp")}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-background hover:opacity-90"
      >
        Visit sponsor <ArrowUpRight aria-hidden className="h-4 w-4" />
      </a>
    </aside>
  );
}
