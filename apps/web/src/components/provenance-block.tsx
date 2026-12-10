import type { Entry } from "@/types/registry";
import {
  ContributorIdentityLink,
  ContributorProfileLink,
  UnverifiedAuthorLabel,
} from "@/components/linked-entry-author";
import { CLAIM_LABEL } from "@/types/registry";
import { ExternalLink } from "lucide-react";
import { GithubIcon } from "@/components/integration-marks";
import { trackEvent, outboundHost } from "@/lib/analytics";
import {
  provenanceLinkAnalyticsData,
  provenanceLinkAnalyticsEvent,
  type ProvenanceLinkKind,
} from "@/lib/provenance-block-cta-events";

export function ProvenanceBlock({
  entry,
  authorSlug,
  submitterSlug,
}: {
  entry: Entry;
  authorSlug?: string;
  submitterSlug?: string;
}) {
  const claim = entry.claimStatus ?? (entry.claimed ? "verified" : "unclaimed");
  const submissionUrl = entry.sourceSubmissionUrl;
  const importPrUrl = entry.importPrUrl;

  const onProvenanceOpen = (href: string, kind: ProvenanceLinkKind) => {
    trackEvent(
      provenanceLinkAnalyticsEvent(),
      provenanceLinkAnalyticsData(entry.category, entry.slug, kind, outboundHost(href)),
    );
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
      <div className="eyebrow mb-3">Provenance</div>
      <dl className="grid grid-cols-2 gap-3">
        <Row
          label="Author"
          value={
            authorSlug ? (
              <ContributorProfileLink slug={authorSlug} label={entry.author} role="author" />
            ) : (
              <UnverifiedAuthorLabel entry={entry} />
            )
          }
        />
        {entry.submittedBy && (
          <Row
            label="Submitted by"
            value={
              <span className="inline-flex items-center gap-1">
                <GithubIcon className="h-3 w-3" aria-hidden />
                <ContributorIdentityLink
                  name={entry.submittedBy}
                  profileUrl={entry.submittedByUrl ?? `https://github.com/${entry.submittedBy}`}
                  slug={submitterSlug}
                />
              </span>
            }
          />
        )}
        {entry.reviewedBy && <Row label="Reviewed by" value={entry.reviewedBy} />}
        {/* reviewedAt falls back to the content's build time, so it is a review
            date only when a named reviewer recorded it. */}
        {entry.reviewedAt && (
          <Row
            label={entry.reviewedBy ? "Reviewed on" : "Updated"}
            value={entry.reviewedAt.slice(0, 10)}
          />
        )}
        <Row label="Added" value={entry.dateAdded} />
        <Row label="Claim" value={CLAIM_LABEL[claim]} />
      </dl>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3 text-xs">
        {submissionUrl && (
          <a
            href={submissionUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() => onProvenanceOpen(submissionUrl, "submission")}
            className="inline-flex items-center gap-1 text-ink-muted hover:text-ink"
          >
            Original submission <ExternalLink className="h-3 w-3" />
          </a>
        )}
        {importPrUrl && (
          <a
            href={importPrUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() => onProvenanceOpen(importPrUrl, "import-pr")}
            className="inline-flex items-center gap-1 text-ink-muted hover:text-ink"
          >
            Import PR <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value}</dd>
    </div>
  );
}
