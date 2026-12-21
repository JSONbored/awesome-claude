import {
  campaignChoices,
  PACKAGE_NAME,
  sponsorshipMessage,
  sponsorshipEmailDraft,
} from "@/lib/sponsorship-inquiry";
import { listingLeadError, submitListingLead } from "@/lib/listing-lead-client";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { CopyButton } from "@/components/copy-button";
import { siteConfig } from "@/lib/site";
import { useRef, useState, type FormEvent } from "react";
import { absoluteUrl } from "@/lib/seo";
import { SponsorshipContact } from "@/components/sponsorship-contact";
import { addPlacementDraft, placementDraft, placementLimits } from "@/lib/placement-preview";
import { placementContact } from "@/lib/placement-contact";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  LeadEmailFallback,
  CommercialDisclosure,
  CommercialLeadSuccess,
} from "@/components/commercial-disclosure";
import { trackEvent } from "@/lib/analytics";
import { Monogram } from "@/components/monogram";
import { GithubIcon } from "@/components/integration-marks";
import { ArrowDown, ArrowUpRight, Megaphone, Check, Heart } from "lucide-react";
import { SPONSOR_OFFER, SPONSOR_SPOTS } from "@/lib/sponsor-lib";
import { useSponsorSpotsTaken } from "@/lib/sponsor-placement";
import {
  advertisePageEgressAnalyticsData,
  advertisePageEgressAnalyticsEvent,
  advertisePageEgressDestination,
  advertisePageSubmitAnalyticsData,
  advertisePageSubmitAnalyticsEvent,
} from "@/lib/advertise-page-cta-events";

const loadCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const { REGISTRY_ENTRIES } = await import("@/data/entries");
  const { CONTRIBUTORS } = await import("@/data/contributors");
  const people = [...CONTRIBUTORS]
    .sort((a, b) => b.acceptedCount - a.acceptedCount)
    .slice(0, 20)
    .map(({ slug, name, handle }) => ({ slug, name: name || handle }));
  return {
    contributors: { people, count: CONTRIBUTORS.length },
    catalog: (["mcp", "skills", "agents"] as const).map((category) => ({
      category,
      count: REGISTRY_ENTRIES.filter((entry) => entry.category === category).length,
    })),
  };
});

const title = "Sponsor HeyClaude";

export const Route = createFileRoute("/sponsor")({
  loader: () => loadCatalog(),
  head: () => ({
    meta: [
      { title },
      {
        name: "description",
        content:
          "Support HeyClaude through GitHub Sponsors or explore company sponsorship rates and labeled placements in the directory, Weekly Brief and GitHub README.",
      },
      { property: "og:title", content: title },
      {
        property: "og:description",
        content: "Support HeyClaude on GitHub or reach developers through a company sponsorship.",
      },
      { property: "og:url", content: absoluteUrl("/sponsor") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/sponsor") }],
  }),
  component: SponsorPage,
});

const SPONSORSHIP_TIER = "sponsored";

const INCLUDED = [
  "Logo and one line on every category page",
  "Logo on the home page, entry pages and every page footer",
  "Your approved listings pinned above organic results with a Sponsored label",
  "A labeled block in each Weekly Brief issue",
  "A labeled mention at the top of the GitHub README",
  "A recap of views and clicks by placement",
];

/** Illustrations only. These must never send campaign impressions or clicks. */
function PlacementPreview({ onUse }: { onUse: (draft: string) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const draft = placementDraft(name, description);
  const product = name.trim() || "Your developer tool";
  const line = description.trim();
  return (
    <>
      <div className="mt-3 rounded-xl border border-border bg-background p-4">
        <div className="flex items-center justify-between gap-3">
          <h4 className="font-display font-semibold text-ink">Try your own copy</h4>
          <button
            type="button"
            disabled={!name && !description}
            onClick={() => {
              setName("");
              setDescription("");
            }}
            className="min-h-9 text-xs text-ink underline underline-offset-4 disabled:text-ink-subtle disabled:no-underline"
          >
            Reset preview
          </button>
        </div>
        <p className="text-sm text-ink-muted">
          Preview text stays in this tab. You choose whether to add it to your inquiry.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <label className="min-w-0 text-sm font-medium text-ink">
            Product name
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={placementLimits.name}
              placeholder="Your developer tool"
              className="mt-1.5 min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base font-normal focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
          <label className="min-w-0 text-sm font-medium text-ink">
            <span className="flex justify-between gap-2">
              One-line description{" "}
              <span aria-hidden="true" className="font-mono text-xs font-normal text-ink-muted">
                {description.length}/{placementLimits.description}
              </span>
            </span>
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={placementLimits.description}
              placeholder="What can someone do with it?"
              className="mt-1.5 min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base font-normal focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <figure className="overflow-hidden rounded-xl border border-border bg-background">
          <figcaption className="border-b border-border bg-surface-2 px-4 py-2 font-mono text-[11px] text-ink-subtle">
            heyclau.de · category pages
          </figcaption>
          <div className="p-4">
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="eyebrow flex items-center gap-1.5 border-b border-border px-4 py-2.5">
                <Heart aria-hidden className="size-3 fill-current text-[oklch(0.68_0.2_20)]" />
                Sponsors
              </div>
              <div className="flex flex-col gap-1 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-5">
                <span className="truncate font-display text-[17px] font-semibold tracking-tight text-ink sm:w-36 sm:shrink-0">
                  <bdi>{product}</bdi>
                </span>
                <span className="min-w-0 text-xs leading-[1.5] text-ink-muted">
                  <bdi>{line || "One line on what it does for people building with Claude."}</bdi>
                </span>
              </div>
              {[0, 1].map((row) => (
                <div key={row} className="border-t border-border px-4 py-4 opacity-60">
                  <div className="h-3 w-28 max-w-full rounded bg-surface-2" />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-ink-subtle">
              Your wordmark takes the place of the name.
            </p>
          </div>
        </figure>
        <figure className="overflow-hidden rounded-xl border border-border bg-background">
          <figcaption className="border-b border-border bg-surface-2 px-4 py-2 font-mono text-[11px] break-all text-ink-subtle">
            github.com/JSONbored/awesome-claude
          </figcaption>
          <div className="space-y-2 p-4 font-mono text-[11px] leading-5 text-ink-muted">
            <div className="font-sans text-base font-semibold text-ink">Awesome Claude</div>
            <div className="rounded-md border-l-2 border-ink/40 bg-surface px-3 py-2">
              <span className="font-semibold text-ink">Sponsored:</span> <bdi>{product}</bdi> —{" "}
              <bdi>{line || "one line on what it does."}</bdi>
            </div>
            <div className="h-2.5 w-48 max-w-full rounded bg-surface-2" />
            <div className="h-2.5 w-56 max-w-full rounded bg-surface-2" />
          </div>
        </figure>
        <figure className="overflow-hidden rounded-xl border border-border bg-background">
          <figcaption className="border-b border-border bg-surface-2 px-4 py-2 font-mono text-[11px] text-ink-subtle">
            Weekly Brief · email and archive
          </figcaption>
          <div className="space-y-3 p-4">
            <div className="font-display text-lg font-semibold text-ink">
              HeyClaude Weekly Brief
            </div>
            <div className="rounded-lg border border-border bg-surface p-3">
              <p className="eyebrow text-ink-muted">Sponsored</p>
              <p className="mt-1 text-sm text-ink">
                <strong>
                  <bdi>{product}</bdi>
                </strong>{" "}
                ·{" "}
                <bdi>
                  {line || "A short example of the task your product helps a team complete."}
                </bdi>
              </p>
              <span className="mt-2 block text-xs text-ink-muted">Visit sponsor ↗</span>
            </div>
            <p className="text-xs text-ink-muted">Included in issues sent during the campaign.</p>
          </div>
        </figure>
        <figure className="overflow-hidden rounded-xl border border-border bg-background">
          <figcaption className="border-b border-border bg-surface-2 px-4 py-2 font-mono text-[11px] text-ink-subtle">
            Your own listings · listed tools only
          </figcaption>
          <div className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="min-w-0 font-display text-lg text-ink">
                <bdi>{product}</bdi>
              </strong>
              <span className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 font-mono text-[11px] uppercase text-ink">
                Sponsored
              </span>
            </div>
            <p className="mt-3 rounded-lg border border-accent/30 bg-accent/5 p-3 text-sm text-ink-muted">
              Pinned first in its category with this label. The ranked list below is unchanged.
            </p>
            <p className="mt-3 text-xs text-ink-muted">
              Only on your own listings, after independent review.
            </p>
          </div>
        </figure>
      </div>
      {draft && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onUse(draft)}
            className="min-h-11 rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90"
          >
            Add copy to inquiry
          </button>
          <span className="text-xs text-ink-muted">Review and edit your notes before sending.</span>
        </div>
      )}
    </>
  );
}

function SponsorPage() {
  const { catalog, contributors }: Awaited<ReturnType<typeof loadCatalog>> = Route.useLoaderData();
  // The founding rate is quoted until its spots are taken; before the count is
  // read it follows the offer alone, so the price does not wait on a request.
  const taken = useSponsorSpotsTaken();
  const founding = (taken ?? 0) < SPONSOR_OFFER.foundingSpots;
  const open = taken === null ? null : Math.max(0, SPONSOR_SPOTS - taken);
  const notes = useRef<HTMLTextAreaElement>(null);

  function insertDraft(draft: string) {
    const field = notes.current;
    if (!field) return;
    setCopyStatus("");
    field.value = addPlacementDraft(field.value, draft);
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }

  const [copyStatus, setCopyStatus] = useState("");

  async function copyInquiry(form: HTMLFormElement) {
    try {
      await navigator.clipboard.writeText(sponsorshipEmailDraft(new FormData(form)));
      setCopyStatus(
        `Draft copied. Paste it into your email to ${placementContact("sponsorship").address}.`,
      );
    } catch {
      setCopyStatus("Clipboard unavailable. You can still select and copy your notes.");
    }
  }

  const [done, setDone] = useState(false);
  const hydrated = useHydrated();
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

    try {
      await submitListingLead({
        kind: "tool",
        tierInterest: SPONSORSHIP_TIER,
        contactName,
        contactEmail: email,
        companyName: company,
        listingTitle: `${PACKAGE_NAME} interest`,
        websiteUrl: website,
        message: sponsorshipMessage(form),
      });
      trackEvent("inquiry_submitted", { surface: "advertise" });
      setDone(true);
    } catch (cause) {
      setError(listingLeadError(cause));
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
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="h-display-1 text-ink">Support HeyClaude</h1>
        <p className="mt-5 text-pretty leading-7 text-ink-muted">
          HeyClaude helps developers choose tools for Claude. Your support helps us review
          submissions, check installation steps and keep the directory free.
        </p>
        <p className="mt-3 text-pretty leading-7 text-ink-muted">
          You can fund maintenance through GitHub or sponsor a clearly labeled placement for your
          company. Every listing goes through the same editorial review.
        </p>
      </header>

      <nav
        aria-label="Ways to support HeyClaude"
        className="mt-6 grid divide-y divide-border overflow-hidden rounded-xl border border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0"
      >
        <a
          href="#media-kit"
          className="flex items-center gap-3 p-5 text-sm font-medium text-ink hover:bg-surface-2"
        >
          <Megaphone aria-hidden className="size-5 text-accent-ink dark:text-accent" />
          Sponsor as a company
          <ArrowDown aria-hidden className="ml-auto size-4 text-ink-muted" />
        </a>
        <a
          href="https://github.com/sponsors/JSONbored"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackEvent("sponsor_github_click")}
          className="flex items-center gap-3 p-5 text-sm font-medium text-ink hover:bg-surface-2"
        >
          <GithubIcon className="size-5" /> GitHub Sponsors
          <ArrowUpRight aria-hidden className="ml-auto size-4 text-ink-muted" />
        </a>
      </nav>

      <section aria-label="Contributors" className="mt-8 border-y border-border py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="eyebrow">{contributors.count} contributors</h2>
          <Link to="/contributors" className="text-sm text-ink-muted hover:text-ink">
            All contributors →
          </Link>
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          Thank you to everyone who has shared a resource with the community.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {contributors.people.map(({ slug, name }) => (
            <Link
              key={slug}
              to="/contributors/$slug"
              params={{ slug }}
              aria-label={name}
              title={name}
              className="rounded-full hover:ring-2 hover:ring-accent"
            >
              <Monogram name={name} size={32} className="rounded-full" />
            </Link>
          ))}
        </div>
      </section>

      <section id="media-kit" aria-labelledby="kit-title" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="kit-title"
            className="font-display text-3xl font-semibold tracking-tight text-ink"
          >
            Sponsor as a company
          </h2>
          <CopyButton
            value={absoluteUrl("/sponsor") + "#media-kit"}
            label="Copy media kit link"
            event="sponsor_kit_copy"
          />
        </div>
        <p className="mt-3 max-w-2xl leading-7 text-ink-muted">
          Reach developers comparing MCP servers, skills and agents in the directory, on the{" "}
          <a href={siteConfig.githubUrl} className="underline underline-offset-4">
            GitHub README
          </a>{" "}
          and in the{" "}
          <Link to="/brief" className="underline underline-offset-4">
            Weekly Brief
          </Link>
          .
        </p>
        <div className="mt-6 grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border">
          {catalog.map(({ category, count }) => (
            <Link
              key={category}
              to="/$category"
              params={{ category }}
              className="p-3 text-xs text-ink-muted hover:bg-surface-2 sm:p-5 sm:text-sm"
            >
              <span className="mb-1 block font-display text-2xl font-semibold tabular-nums text-ink">
                {count.toLocaleString("en-US")}
              </span>
              {category === "mcp" ? "MCP servers" : category === "agents" ? "Agents" : "Skills"}
            </Link>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-border bg-surface p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
            <div>
              <h3 className="eyebrow">{PACKAGE_NAME}</h3>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-4xl font-semibold tracking-tight text-ink">
                  ${founding ? SPONSOR_OFFER.foundingMonthly : SPONSOR_OFFER.monthly}
                </span>
                <span className="text-base text-ink-muted">a month</span>
                {founding ? (
                  <span className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-xs text-ink">
                    Founding rate
                  </span>
                ) : null}
              </p>
              <p className="mt-2 text-sm font-medium text-ink">
                {SPONSOR_OFFER.minimumMonths}-month minimum · 30-day placement windows
              </p>
              {founding ? (
                <p className="mt-1 text-sm text-ink-muted">
                  For the first {SPONSOR_OFFER.foundingSpots} sponsors, kept for{" "}
                  {SPONSOR_OFFER.foundingMonths} months. Then ${SPONSOR_OFFER.monthly} a month.
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 sm:items-end">
              <a
                href="#sponsorship-form"
                onClick={() => trackEvent("placement_form_open", { topic: "sponsorship" })}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 text-sm font-medium text-background hover:bg-ink/90"
              >
                {open === 0 ? "Ask about the next opening" : "Check availability"}
              </a>
              <p className="min-h-5 text-center text-sm text-ink-muted sm:text-right">
                {open === null
                  ? null
                  : open === 0
                    ? `All ${SPONSOR_SPOTS} spots are taken`
                    : `${open} of ${SPONSOR_SPOTS} spots open`}
              </p>
            </div>
          </div>
          <ul className="mt-5 grid gap-x-8 gap-y-2.5 border-t border-border pt-5 text-sm text-ink sm:grid-cols-2">
            {INCLUDED.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-trust-trusted" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <details className="mt-4 rounded-lg border border-border p-4 text-sm">
          <summary className="cursor-pointer font-medium text-ink">Preview a placement</summary>
          <PlacementPreview onUse={insertDraft} />
        </details>
        <details className="mt-4 rounded-lg border border-border bg-background p-4 text-sm">
          <summary className="cursor-pointer font-medium text-ink">
            What your campaign recap includes
          </summary>
          <dl className="mt-3 divide-y divide-border text-ink-muted">
            {[
              ["Campaign window", "Start and end dates, with links to published placements."],
              [
                "On-site placements",
                "Recorded views and outbound clicks by placement, where available.",
              ],
              [
                "GitHub README",
                "Tagged visits to HeyClaude. GitHub does not report individual mention views.",
              ],
              [
                "Weekly Brief",
                "Issue dates and archive links. Archive views are separate from email opens.",
              ],
            ].map(([label, detail]) => (
              <div key={label} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
                <dt className="font-medium text-ink">{label}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-ink-muted">
            We mark missing data as unavailable. We never infer sales or unique reach from clicks.
          </p>
        </details>
        <p className="mt-4 text-sm leading-6 text-ink-muted">
          We agree on dates, copy, reporting, cancellation and refund terms before invoicing. Each
          placement ends on the agreed date. Use direct links only. Affiliate links, referral codes
          and commissions are ineligible, including in tool results.
        </p>
      </section>
      <div id="contact" className="scroll-mt-24">
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
          <form
            method="post"
            aria-busy={!hydrated || submitting}
            id="sponsorship-form"
            onSubmit={submitLead}
            onInput={() => setCopyStatus("")}
            className="scroll-mt-24 rounded-xl border border-border bg-surface p-6"
          >
            <h2 className="font-display text-xl font-semibold text-ink">Ask about sponsorship</h2>
            <p className="mt-2 text-sm text-ink-muted">
              Editorial review is free, even for paid products. Submit an integration at{" "}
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
              . Use this form to ask about paid placements. An inquiry creates no commitment.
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
              <fieldset className="min-w-0 border-t border-border pt-4">
                <legend className="sr-only">Optional campaign details</legend>
                <p className="mb-3 text-sm text-ink-muted">
                  Optional details help us suggest a suitable window.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {campaignChoices.map(({ name, label, options }) => (
                    <label key={name} className="block min-w-0">
                      <span className="eyebrow mb-1.5 block">{label}</span>
                      <select
                        name={name}
                        defaultValue=""
                        className="h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="">Undecided</option>
                        {options.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <div className="eyebrow mb-1.5">Launch notes (optional)</div>
                <textarea
                  ref={notes}
                  name="launch"
                  rows={4}
                  placeholder="Tell us who the product helps and any dates you have in mind."
                  className="w-full rounded-md border border-border bg-background p-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={!hydrated || submitting}
                  className="inline-flex h-10 items-center rounded-md bg-ink px-4 text-sm font-medium text-background hover:bg-ink/90 disabled:opacity-50"
                >
                  {submitting ? "Sending…" : "Request a sponsorship"}
                </button>
                <button
                  type="button"
                  disabled={!hydrated || submitting}
                  onClick={(event) => {
                    const form = event.currentTarget.form;
                    if (form) void copyInquiry(form);
                  }}
                  className="inline-flex min-h-10 items-center rounded-md border border-border px-4 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-50"
                >
                  Copy email draft
                </button>
              </div>
              <p role="status" className="text-xs leading-5 text-ink-muted">
                {copyStatus ||
                  "The email draft includes your company, website and campaign details. Copying it sends nothing."}
              </p>
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                  <LeadEmailFallback topic="sponsorship" />
                </Alert>
              )}
            </div>
          </form>

          <div className="space-y-4">
            <div>
              <p className="text-sm text-ink-muted">Prefer to ask by email?</p>
              <div className="mt-2 flex">
                <SponsorshipContact topic="sponsorship" />
              </div>
            </div>
            <CommercialDisclosure />
          </div>
        </div>
      </div>
      <p className="mt-6 text-sm text-ink-muted">
        Hiring?{" "}
        <Link to="/jobs/post" className="underline underline-offset-4">
          Post a job
        </Link>{" "}
        on the{" "}
        <Link to="/jobs" className="underline underline-offset-4">
          jobs board
        </Link>
        .
      </p>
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
