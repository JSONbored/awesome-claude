import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { absoluteUrl } from "@/lib/seo";
import { publicEnv } from "@/lib/site-lib";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CommercialDisclosure, CommercialLeadSuccess } from "@/components/commercial-disclosure";
import { submitListingLead } from "@/lib/listing-lead-client";
import { trackEvent } from "@/lib/analytics";
import {
  advertisePageEgressAnalyticsData,
  advertisePageEgressAnalyticsEvent,
  advertisePageEgressDestination,
  advertisePageSubmitAnalyticsData,
  advertisePageSubmitAnalyticsEvent,
} from "@/lib/advertise-page-cta-events";

export const Route = createFileRoute("/advertise")({
  head: () => ({
    meta: [
      { title: "Advertise on HeyClaude" },
      {
        name: "description",
        content: "Sponsor the HeyClaude MCP directory and the awesome-claude README for 30 days.",
      },
      { property: "og:url", content: absoluteUrl("/advertise") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/advertise") }],
  }),
  component: AdvertisePage,
});

const PACKAGE_NAME = "30-day MCP sponsorship";
const SPONSORSHIP_TIER = "sponsored";
const sponsorshipEmail = publicEnv("VITE_HEYCLAUDE_SPONSORSHIP_EMAIL");

function AdvertisePage() {
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submitLead(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    trackEvent(
      advertisePageSubmitAnalyticsEvent(),
      advertisePageSubmitAnalyticsData(SPONSORSHIP_TIER),
    );
    setSubmitting(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const contactName = String(form.get("contactName") ?? "").trim();
    const company = String(form.get("company") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const website = String(form.get("website") ?? "").trim();
    const launch = String(form.get("launch") ?? "").trim();

    try {
      await submitListingLead({
        kind: "tool",
        tierInterest: SPONSORSHIP_TIER,
        contactName,
        contactEmail: email,
        companyName: company,
        listingTitle: `${PACKAGE_NAME} interest`,
        websiteUrl: website,
        message: [`Plan: ${PACKAGE_NAME}`, launch ? `Launch context: ${launch}` : ""]
          .filter(Boolean)
          .join("\n\n"),
      });
      setDone(true);
    } catch {
      setError("Sponsorship interest could not be submitted. Check required fields and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <CommercialLeadSuccess
        title="Interest received"
        body="We’ll review the product and follow up about availability, copy, and campaign dates."
        action={(() => {
          const destination = advertisePageEgressDestination("retry");
          if (!destination) return null;
          return (
            <Link
              to={destination.to}
              className="inline-flex h-10 items-center rounded-md border border-border bg-surface px-4 text-sm text-ink hover:bg-surface-2"
              onClick={() => {
                trackEvent(
                  advertisePageEgressAnalyticsEvent(),
                  advertisePageEgressAnalyticsData("retry"),
                );
                setDone(false);
              }}
            >
              Submit another request
            </Link>
          );
        })()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="eyebrow">Sponsorship</div>
      <h1 className="mt-2 h-display-1 text-ink text-balance">
        Reach the people building with Claude.
      </h1>
      <p className="mt-4 max-w-2xl text-pretty text-base text-ink-muted sm:text-lg">
        Feature your developer tool where people browse MCP servers and discover new Claude
        workflows.
      </p>

      <section className="mt-8 rounded-xl border border-border bg-surface p-6">
        <h2 className="font-display text-2xl font-semibold text-ink">{PACKAGE_NAME}</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Ask about availability and pricing for your launch dates.
        </p>
        <ul className="ml-5 mt-4 list-disc space-y-2 text-sm text-ink">
          <li>
            One labeled sponsor card above the organic results on the{" "}
            <Link to="/$category" params={{ category: "mcp" }} className="underline">
              MCP directory
            </Link>
            .
          </li>
          <li>A labeled mention near the top of the awesome-claude GitHub README.</li>
          <li>
            A recap with measured card views, tracked outbound clicks, and tagged GitHub visits.
          </li>
        </ul>
        <div className="mt-5 rounded-lg border border-border px-4 py-3 text-sm">
          <p className="eyebrow text-ink-muted">Example placement</p>
          <p className="mt-1 font-medium text-ink">Sponsored · Example Developer Tool</p>
          <p className="mt-1 text-ink-muted">Connect your development workspace to Claude.</p>
        </div>
        <p className="mt-4 text-sm text-ink-muted">
          Send your product name, HTTPS landing page, short description, and preferred dates. Your
          order confirms both placements, the 30-day window, approved copy, reporting, and
          cancellation and refund terms before invoicing.
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          Both placements end on the agreed date. Sponsorship is labeled and has no effect on
          editorial ranking or trust badges.
        </p>
      </section>

      <div className="mt-12 grid gap-6 lg:grid-cols-[1fr_320px]">
        <form onSubmit={submitLead} className="rounded-xl border border-border bg-surface p-6">
          <div className="eyebrow">Get in touch</div>
          <p className="mt-2 text-sm text-ink-muted">
            Free directory submissions stay on{" "}
            {(() => {
              const destination = advertisePageEgressDestination("submit");
              if (!destination) return "/submit";
              return (
                <Link
                  to={destination.to}
                  onClick={() =>
                    trackEvent(
                      advertisePageEgressAnalyticsEvent(),
                      advertisePageEgressAnalyticsData("submit"),
                    )
                  }
                  className="text-ink underline"
                >
                  /submit
                </Link>
              );
            })()}
            . This form is for paid placement interest only.
          </p>
          <div className="mt-4 space-y-4">
            <Field name="contactName" label="Your name" required />
            <Field name="company" label="Company" required />
            <Field name="email" label="Work email" type="email" required />
            <Field
              name="website"
              label="Product or company URL"
              type="url"
              required
              placeholder="https://example.com"
            />
            <label className="block">
              <div className="eyebrow mb-1.5">What are you launching?</div>
              <textarea
                name="launch"
                rows={4}
                placeholder="Campaign goals, audience, timing, and any category fit notes."
                className="w-full rounded-md border border-border bg-background p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90 disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Request a sponsorship"}
            </button>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        </form>

        <div className="space-y-4">
          {sponsorshipEmail ? (
            <p className="text-sm text-ink-muted">
              For sponsorship questions, email{" "}
              <a href={`mailto:${sponsorshipEmail}`} className="text-ink underline">
                {sponsorshipEmail}
              </a>
              .
            </p>
          ) : null}
          <CommercialDisclosure />
        </div>
      </div>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  required,
  placeholder,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <div className="eyebrow mb-1.5">
        {label}
        {required && " *"}
      </div>
      <input
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
    </label>
  );
}
