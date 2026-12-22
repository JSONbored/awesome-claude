import { editorialPolicy } from "@heyclaude/mcp/editorial-policy";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { trackEvent } from "@/lib/analytics";
import {
  legalPageEgressAnalyticsData,
  legalPageEgressAnalyticsEvent,
  legalPageEgressDestination,
  legalPageSectionAnalyticsData,
  legalPageSectionAnalyticsEvent,
  legalPageSectionDestination,
  type LegalPageDestination,
  type LegalPageSectionId,
} from "@/lib/legal-page-cta-events";
import { absoluteUrl } from "@/lib/seo";

function trackLegalEgress(destination: LegalPageDestination) {
  trackEvent(legalPageEgressAnalyticsEvent(), legalPageEgressAnalyticsData(destination));
}

function LegalEgressLink({
  destination,
  children,
  className = "text-ink underline",
}: {
  destination: LegalPageDestination;
  children: React.ReactNode;
  className?: string;
}) {
  const dest = legalPageEgressDestination(destination);
  if (!dest) return <>{children}</>;
  if (dest.kind === "href") {
    return (
      <a
        className={className}
        href={dest.href}
        target="_blank"
        rel="noreferrer"
        onClick={() => trackLegalEgress(destination)}
      >
        {children}
      </a>
    );
  }
  return (
    <Link to={dest.to} onClick={() => trackLegalEgress(destination)} className={className}>
      {children}
    </Link>
  );
}

export const Route = createFileRoute("/legal")({
  head: () => ({
    meta: [
      { title: "Legal — HeyClaude" },
      {
        name: "description",
        content: "Terms, privacy, content policy, and trademark notices for HeyClaude.",
      },
      { property: "og:title", content: "Legal — HeyClaude" },
      {
        property: "og:description",
        content: "Plain-English terms, privacy, content policy, and trademarks.",
      },
      { property: "og:url", content: absoluteUrl("/legal") },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/legal") }],
  }),
  component: LegalPage,
});

const SECTIONS: { id: LegalPageSectionId; label: string }[] = [
  { id: "terms", label: "Terms of use" },
  { id: "privacy", label: "Privacy" },
  { id: "content", label: "Content policy" },
  { id: "trademarks", label: "Trademarks" },
  { id: "dmca", label: "DMCA & takedown" },
  { id: "contact", label: "Contact" },
];

function LegalPage() {
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <Breadcrumbs home items={[{ label: "Legal" }]} />
      <div className="mt-4 grid grid-cols-1 gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <div className="eyebrow">Legal</div>
          <h1 className="mt-2 h-display-2 text-ink text-balance">Plain-English legal</h1>
          <p className="mt-2 text-xs text-ink-muted">Last updated 2026-12-22.</p>
          <nav className="mt-5 space-y-1 text-sm">
            {SECTIONS.map((s, rowIndex) => {
              const destination = legalPageSectionDestination(s.id);
              if (!destination) return null;
              return (
                <a
                  key={s.id}
                  href={destination.href}
                  onClick={() =>
                    trackEvent(
                      legalPageSectionAnalyticsEvent(),
                      legalPageSectionAnalyticsData(s.id, rowIndex, SECTIONS.length),
                    )
                  }
                  className="block rounded-md px-2 py-1 text-ink-muted hover:bg-surface-2 hover:text-ink"
                >
                  {s.label}
                </a>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0">
          <Section id="terms" title="Terms of use">
            HeyClaude is provided as-is. We index third-party resources but do not endorse, sandbox,
            or warrant them. Always review the source before installing anything that touches your
            filesystem, network, or credentials.
          </Section>

          <Section id="privacy" title="Privacy">
            We collect minimal analytics: page views, search queries (truncated), and anonymous
            trust votes. No accounts are required to browse or submit. Submission forms collect only
            the metadata you provide. We never sell user data.
            <span className="mt-3 block">
              <strong>Website analytics.</strong> Our analytics service uses your IP address and
              browser information to distinguish visits and estimate location. Encrypted delivery
              copies expire after seven days at the next daily cleanup. If delivery fails, we may
              temporarily store the event and those details in encrypted form. We retry delivery for
              up to 24 hours and remove delivered or expired entries from the queue.
            </span>
            <span className="mt-3 block">
              <strong>Remote MCP tools.</strong> When you use the hosted connector, your client
              sends tool inputs such as searches and draft fields to HeyClaude on Cloudflare. We
              process them to answer the request. The server does not save those inputs to a
              database or send them to the projects you look up. Draft links can contain the fields
              you entered. Keep sensitive information out of drafts and review links before sharing.
            </span>
            <span className="mt-3 block">
              We use the connecting IP address for rate limits in one-minute windows. The server can
              report request metadata and errors for troubleshooting. Persistent Worker logging is
              disabled. Your MCP client and Cloudflare have their own data retention policies.
            </span>
            <span className="mt-3 block">
              <strong>MCP usage statistics.</strong> We keep daily totals for hosted MCP requests.
              We send PostHog registered tool and prompt names, resource types, input field names,
              result counts, timing, error categories, code locations and limited client and
              protocol details, such as the model if the client names it. We infer the goal from the
              operation. No tool asks for anything that only serves these statistics. If a client
              sends an ID for a conversation, we link its calls by a keyed hash of that ID, which
              changes daily at midnight UTC. Otherwise we use a random ID per request. We use all of
              this to see which tools help and which fail. PostHog deletes the events after two
              years at the latest. We keep the daily totals, which say how often a tool was used and
              not by whom. These analytics exclude search text, draft contents, listing identifiers,
              response text, raw identifiers and IP addresses. We disable person profiles and
              geolocation. To skip both usage counts and PostHog, send <code>DNT: 1</code> or{" "}
              <code>Sec-GPC: 1</code> on each hosted MCP request. Rate limits still apply.
            </span>
          </Section>

          <Section id="content" title="Content policy">
            {editorialPolicy.standard} Resources must be useful, accurately described and backed by
            a verifiable source. Disclose costs, permissions, risks and data sharing. We decline
            malicious content, thin promotion and affiliate, cashback or referral funnels.{" "}
            <Link to="/submit" hash="editorial-policy" className="text-ink underline">
              See the listing criteria
            </Link>
            .
            <span className="mt-3 block">
              {editorialPolicy.sponsorship} For placements,{" "}
              <LegalEgressLink destination="advertise">advertise</LegalEgressLink>. To hire,{" "}
              <LegalEgressLink destination="jobs-post">post a job</LegalEgressLink>. Maintainers may
              remove anything that violates these rules.
            </span>
          </Section>

          <Section id="trademarks" title="Trademarks">
            Claude, Anthropic, MCP, Cursor, Raycast, and other product names belong to their
            respective owners. HeyClaude is not affiliated with Anthropic.
          </Section>

          <Section id="dmca" title="DMCA and takedown">
            If you're an author or maintainer and want a listing removed or corrected, use{" "}
            <LegalEgressLink destination="claim">update a listing</LegalEgressLink> or open an issue
            on the public repo.
          </Section>

          <Section id="contact" title="Contact">
            Reach maintainers via the{" "}
            <LegalEgressLink destination="github-issues">GitHub issue tracker</LegalEgressLink>. The
            full policy texts live on{" "}
            <LegalEgressLink destination="github-repo">GitHub</LegalEgressLink>.
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border py-7 first:border-0 first:pt-0">
      <h2 className="font-display text-xl font-semibold tracking-tight text-ink">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{children}</p>
    </section>
  );
}
