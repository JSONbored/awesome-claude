import { Plus, Mail, ArrowUpRight, ShieldCheck } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { IntegrationMark } from "@/components/integration-marks";
import { PARTNER_ROLE_LABEL, PARTNERS, SPONSORS, type Partner } from "@/data/sponsors";
import { sponsorKindLabel } from "@/lib/sponsor-kind-lib";
import { trackEvent } from "@/lib/analytics";
import {
  sponsorsSectionCreditAnalyticsData,
  sponsorsSectionCreditAnalyticsEvent,
  sponsorsSectionEgressAnalyticsData,
  sponsorsSectionEgressAnalyticsEvent,
  sponsorsSectionEgressDestination,
  sponsorsSectionPartnerAnalyticsData,
  sponsorsSectionPartnerAnalyticsEvent,
} from "@/lib/sponsors-section-cta-events";

export function SponsorsSection() {
  const filled = PARTNERS.filter((p) => p.slotState === "filled");
  const open = PARTNERS.filter((p) => p.slotState === "open");
  const legalDestination = sponsorsSectionEgressDestination("legal");
  const advertiseDestination = sponsorsSectionEgressDestination("advertise");

  return (
    <div className="flex flex-col gap-10">
      {/* Powered by — slim credits strip */}
      <div>
        <div className="flex items-baseline justify-between">
          <div>
            <div className="eyebrow">Powered by</div>
            <h3 className="mt-1 font-display text-lg font-semibold tracking-tight text-ink">
              Credits + infrastructure
            </h3>
          </div>
          {legalDestination ? (
            <Link
              to={legalDestination.to}
              className="text-xs font-medium text-ink-muted hover:text-ink"
              onClick={() =>
                trackEvent(
                  sponsorsSectionEgressAnalyticsEvent(),
                  sponsorsSectionEgressAnalyticsData("legal"),
                )
              }
            >
              Sponsorship policy →
            </Link>
          ) : null}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-6">
          {SPONSORS.map((s, i) => (
            <li key={s.slug}>
              <a
                href={s.url}
                target="_blank"
                rel="sponsored noopener noreferrer"
                title={s.note}
                onClick={() =>
                  trackEvent(
                    sponsorsSectionCreditAnalyticsEvent(),
                    sponsorsSectionCreditAnalyticsData(s.slug, s.kind, i, SPONSORS.length),
                  )
                }
                className="group flex h-full flex-col items-center justify-center gap-1.5 bg-surface px-3 py-5 text-center text-ink-muted transition-colors duration-200 ease-out hover:bg-surface-2 hover:text-ink"
              >
                {s.mark ? (
                  <IntegrationMark
                    name={s.mark}
                    size={20}
                    className="opacity-60 grayscale transition-[opacity,filter] duration-300 ease-out group-hover:opacity-100 group-hover:grayscale-0"
                  />
                ) : (
                  <span className="text-[10px] uppercase tracking-wider text-ink-subtle">
                    {sponsorKindLabel(s.kind)}
                  </span>
                )}
                <span className="text-xs font-medium text-ink">{s.name}</span>
                <span className="line-clamp-1 text-[11px] text-ink-subtle">{s.tagline}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>

      {/* Featured partners + open slots */}
      <div>
        <div className="flex items-baseline justify-between">
          <div>
            <div className="eyebrow">Ecosystem partners</div>
            <h3 className="mt-1 font-display text-lg font-semibold tracking-tight text-ink">
              {filled.length > 0
                ? `${filled.length} active · ${open.length} open`
                : `${open.length} open partnership slots`}
            </h3>
          </div>
          <Link
            to="/sponsor"
            hash="media-kit"
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-surface-2"
          >
            <Mail aria-hidden className="size-4" /> Become a partner
          </Link>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filled.map((p, i) => (
            <PartnerCard key={p.slug} partner={p} rowIndex={i} partnerCount={filled.length} />
          ))}
          {open.map((p) => (
            <OpenSlotCard key={p.slug} partner={p} />
          ))}
        </div>
      </div>

      {/* Transparency disclosure */}
      <aside className="rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-trust-trusted" />
          <div className="space-y-1">
            <p className="font-medium text-ink">What sponsorship does and doesn't do</p>
            <ul className="ml-4 list-disc space-y-0.5 text-xs">
              <li>Sponsorships never affect ranking, trust badges, or registry inclusion.</li>
              <li>Source-backed entries remain free and reviewed identically.</li>
              <li>Every paid placement carries a visible "Sponsor" label.</li>
              <li>
                Explore all paid placements on{" "}
                {advertiseDestination ? (
                  <Link
                    to={advertiseDestination.to}
                    className="text-ink underline-offset-2 hover:underline"
                    onClick={() =>
                      trackEvent(
                        sponsorsSectionEgressAnalyticsEvent(),
                        sponsorsSectionEgressAnalyticsData("advertise"),
                      )
                    }
                  >
                    /sponsor
                  </Link>
                ) : (
                  "/sponsor"
                )}
                .
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}

function PartnerCard({
  partner,
  rowIndex,
  partnerCount,
}: {
  partner: Partner;
  rowIndex: number;
  partnerCount: number;
}) {
  return (
    <a
      href={partner.url}
      target="_blank"
      rel="sponsored noopener noreferrer"
      onClick={() =>
        trackEvent(
          sponsorsSectionPartnerAnalyticsEvent(),
          sponsorsSectionPartnerAnalyticsData(partner.slug, partner.role, rowIndex, partnerCount),
        )
      }
      className="group flex flex-col gap-3 rounded-xl border border-border bg-surface p-5 transition-colors duration-200 ease-out hover:bg-surface-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {partner.mark ? (
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-2">
              <IntegrationMark name={partner.mark} size={16} />
            </span>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-2 font-display text-sm font-semibold text-ink">
              {partner.name.slice(0, 2)}
            </span>
          )}
          <div>
            <div className="font-display text-sm font-semibold text-ink">{partner.name}</div>
            <div className="text-[10px] uppercase tracking-wider text-ink-subtle">
              {PARTNER_ROLE_LABEL[partner.role]}
              {partner.since && ` · since ${partner.since}`}
            </div>
          </div>
        </div>
        <ArrowUpRight className="h-3.5 w-3.5 text-ink-subtle transition-colors duration-200 ease-out group-hover:text-ink" />
      </div>
      <p className="text-sm text-ink-muted">{partner.valueExchange}</p>
      <span className="mt-auto inline-flex w-fit items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
        Sponsor
      </span>
    </a>
  );
}

function OpenSlotCard({ partner }: { partner: Partner }) {
  return (
    <Link
      to="/sponsor"
      hash="media-kit"
      className="group flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface/40 p-5 text-left transition-colors duration-200 ease-out hover:border-accent/40 hover:bg-surface"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-md border border-dashed border-border bg-background text-ink-subtle transition-colors duration-200 ease-out group-hover:border-accent/40 group-hover:text-ink">
            <Plus className="h-4 w-4" />
          </span>
          <div>
            <div className="font-display text-sm font-semibold text-ink">Open slot</div>
            <div className="text-[10px] uppercase tracking-wider text-ink-subtle">
              {PARTNER_ROLE_LABEL[partner.role]}
            </div>
          </div>
        </div>
      </div>
      <p className="text-sm text-ink-muted">{partner.valueExchange}</p>
      <span className="mt-auto inline-flex w-fit items-center gap-1 text-xs font-medium text-ink-muted group-hover:text-ink">
        Reach out →
      </span>
    </Link>
  );
}
