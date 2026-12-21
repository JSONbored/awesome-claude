import { Link } from "@tanstack/react-router";
import type { Entry } from "@/types/registry";
import { authorMatchesSubmitter, type EntryAttributionLinks } from "@/lib/contributor-identity";
import { trackEvent } from "@/lib/analytics";
import {
  contributorAttributionAnalyticsData,
  contributorAttributionAnalyticsEvent,
  contributorAttributionProfileDestination,
  type ContributorAttributionRole,
} from "@/lib/contributor-attribution-cta-events";

export function ContributorProfileLink({
  slug,
  label,
  role,
  className = "text-ink hover:underline",
}: {
  slug: string;
  label: string;
  role: ContributorAttributionRole;
  className?: string;
}) {
  const destination = contributorAttributionProfileDestination(slug);
  if (!destination) {
    return <span className={className}>{label}</span>;
  }
  return (
    <Link
      to={destination.to}
      params={destination.params}
      className={className}
      onClick={() =>
        trackEvent(
          contributorAttributionAnalyticsEvent(),
          contributorAttributionAnalyticsData("profile", role, slug),
        )
      }
    >
      {label}
    </Link>
  );
}

function ExternalSubmitterLink({
  entry,
  className = "text-ink hover:underline",
}: {
  entry: Pick<Entry, "submittedBy" | "submittedByUrl">;
  className?: string;
}) {
  if (!entry.submittedBy) return null;
  const href = entry.submittedByUrl ?? `https://github.com/${entry.submittedBy}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer ugc nofollow"
      className={className}
      onClick={() =>
        trackEvent(
          contributorAttributionAnalyticsEvent(),
          contributorAttributionAnalyticsData("external", "submitter"),
        )
      }
    >
      {entry.submittedBy}
    </a>
  );
}

export function UnverifiedAuthorLabel({
  entry,
  className = "text-ink hover:underline",
}: {
  entry: Pick<Entry, "author" | "authorProfileUrl">;
  className?: string;
}) {
  if (entry.authorProfileUrl) {
    return (
      <a
        href={entry.authorProfileUrl}
        target="_blank"
        rel="noreferrer ugc nofollow"
        className={className}
        onClick={() =>
          trackEvent(
            contributorAttributionAnalyticsEvent(),
            contributorAttributionAnalyticsData("external", "author"),
          )
        }
      >
        {entry.author}
      </a>
    );
  }

  return <span className={className.replace("hover:underline", "").trim()}>{entry.author}</span>;
}

export function LinkedEntryAuthor({
  entry,
  links,
  className,
  showSubmitter = true,
}: {
  entry: Entry;
  links: EntryAttributionLinks;
  className?: string;
  /** Listing rows name the maker only; the submitter is credited on the entry page. */
  showSubmitter?: boolean;
}) {
  const { verifiedAuthor, author, submitter } = links;
  const sameIdentity = authorMatchesSubmitter(entry.author, entry.submittedBy);

  if (verifiedAuthor) {
    return (
      <span className={className}>
        by <ContributorProfileLink slug={verifiedAuthor} label={entry.author} role="author" />
      </span>
    );
  }

  const authorLabel = author ? (
    <ContributorProfileLink slug={author} label={entry.author} role="author" />
  ) : (
    <UnverifiedAuthorLabel entry={entry} />
  );

  if (!showSubmitter || !entry.submittedBy || sameIdentity) {
    return <span className={className}>by {authorLabel}</span>;
  }

  return (
    <span className={className}>
      by {authorLabel}
      {" · submitted by "}
      {submitter ? (
        <ContributorProfileLink slug={submitter} label={entry.submittedBy} role="submitter" />
      ) : (
        <ExternalSubmitterLink entry={entry} />
      )}
    </span>
  );
}

export function ContributorIdentityLink({
  name,
  profileUrl,
  slug,
  className = "text-ink hover:underline",
}: {
  name: string;
  profileUrl?: string;
  slug?: string;
  className?: string;
}) {
  if (slug) {
    return (
      <ContributorProfileLink slug={slug} label={name} role="identity" className={className} />
    );
  }
  if (profileUrl) {
    return (
      <a
        href={profileUrl}
        target="_blank"
        rel="noreferrer ugc nofollow"
        className={className}
        onClick={() =>
          trackEvent(
            contributorAttributionAnalyticsEvent(),
            contributorAttributionAnalyticsData("external", "identity"),
          )
        }
      >
        {name}
      </a>
    );
  }
  return <span className={className.replace("hover:underline", "").trim()}>{name}</span>;
}
