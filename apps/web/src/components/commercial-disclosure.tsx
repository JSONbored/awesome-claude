import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { siteConfig } from "@/lib/site";
import { trackEvent } from "@/lib/analytics";
import {
  commercialDisclosureEgressAnalyticsData,
  commercialDisclosureEgressAnalyticsEvent,
  commercialDisclosureEgressDestination,
} from "@/lib/commercial-disclosure-cta-events";

export function CommercialDisclosure({ className = "" }: { className?: string }) {
  const legalDestination = commercialDisclosureEgressDestination("legal");

  return (
    <aside
      className={`rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted ${className}`}
    >
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-trust-trusted" />
        <div className="space-y-2">
          <p className="font-medium text-ink">How editorial review works</p>
          <ul className="ml-4 list-disc space-y-1 text-xs">
            <li>Directory listings are free. We apply the same criteria to free and paid tools.</li>
            <li>We label paid placements. They have no effect on acceptance or organic ranking.</li>
            <li>Trust and source badges depend on verified evidence.</li>
            <li>Maintainers confirm fit and terms before checkout or publication.</li>
          </ul>
          <p className="text-xs">
            Policy details live on{" "}
            {legalDestination ? (
              <Link
                to={legalDestination.to}
                className="text-ink underline-offset-2 hover:underline"
                onClick={() =>
                  trackEvent(
                    commercialDisclosureEgressAnalyticsEvent(),
                    commercialDisclosureEgressAnalyticsData("legal"),
                  )
                }
              >
                /legal
              </Link>
            ) : (
              "/legal"
            )}
            .
          </p>
        </div>
      </div>
    </aside>
  );
}

export function CommercialLeadSuccess({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center sm:px-6">
      <h1 className="h-display-2 text-ink text-balance">{title}</h1>
      <p className="mt-2 text-sm text-ink-muted">{body}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}

export function LeadEmailFallback({ topic }: { topic: "jobs" | "sponsorship" | "general" }) {
  const address =
    topic === "jobs"
      ? siteConfig.jobsEmail
      : topic === "sponsorship"
        ? siteConfig.sponsorshipEmail
        : siteConfig.contactEmail;
  return (
    <a
      className="mt-2 inline-block break-all text-ink underline underline-offset-4"
      href={`mailto:${address}`}
    >
      Email {address} instead
    </a>
  );
}
