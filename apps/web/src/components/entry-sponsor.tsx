import { useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { CommercialDisclosure } from "@/components/commercial-disclosure";
import type { ActiveSponsor } from "@/lib/sponsor-lib";
import { trackSponsorClick, useSponsorImpression } from "@/lib/sponsor-placement";

export function EntrySponsorLabel() {
  return (
    <span className="inline-flex items-center rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-ink">
      Sponsored
    </span>
  );
}

export function EntrySponsorNotice({ sponsor }: { sponsor: ActiveSponsor }) {
  const notice = useRef<HTMLElement>(null);
  useSponsorImpression(notice, sponsor.campaign, "entry");

  return (
    <section ref={notice} aria-label="Sponsored placement" className="mt-4 max-w-2xl space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-sm text-ink-muted">
        <EntrySponsorLabel />
        <span className="min-w-0 flex-1">
          Paid placement. It does not change ranking or review.
        </span>
        <a
          href={sponsor.href}
          rel="sponsored"
          onClick={() => trackSponsorClick(sponsor.campaign, "entry")}
          className="inline-flex items-center gap-1 font-medium text-ink hover:underline"
        >
          Visit {sponsor.name} <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
        </a>
      </div>
      <CommercialDisclosure />
    </section>
  );
}
