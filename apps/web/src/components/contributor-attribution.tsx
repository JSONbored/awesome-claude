import type { Entry } from "@/types/registry";
import {
  contributorForDisplayAuthor,
  contributorForVerifiedAuthor,
  entryAttributionLinks,
  findContributorForIdentity,
} from "@/data/contributors";
import { trackEvent } from "@/lib/analytics";
import {
  contributorAttributionAnalyticsData,
  contributorAttributionAnalyticsEvent,
} from "@/lib/contributor-attribution-cta-events";
import {
  ContributorProfileLink,
  LinkedEntryAuthor,
  UnverifiedAuthorLabel,
} from "./linked-entry-author";

export function EntryAuthorAttribution({ entry, className }: { entry: Entry; className?: string }) {
  return (
    <LinkedEntryAuthor entry={entry} className={className} links={entryAttributionLinks(entry)} />
  );
}

export function ProvenanceAuthorAttribution({
  entry,
  className = "text-ink hover:underline",
}: {
  entry: Entry;
  className?: string;
}) {
  const verifiedAuthor = contributorForVerifiedAuthor(entry.author, entry.submittedBy);
  const authorContributor = contributorForDisplayAuthor(entry);

  if (verifiedAuthor) {
    return (
      <ContributorProfileLink
        slug={verifiedAuthor.slug}
        label={entry.author}
        role="author"
        className={className}
      />
    );
  }

  if (authorContributor) {
    return (
      <ContributorProfileLink
        slug={authorContributor.slug}
        label={entry.author}
        role="author"
        className={className}
      />
    );
  }

  return <UnverifiedAuthorLabel entry={entry} className={className} />;
}

export function ContributorIdentityLink({
  name,
  profileUrl,
  className = "text-ink hover:underline",
}: {
  name: string;
  profileUrl?: string;
  className?: string;
}) {
  const contributor = findContributorForIdentity(name, profileUrl);
  if (contributor) {
    return (
      <ContributorProfileLink
        slug={contributor.slug}
        label={name}
        role="identity"
        className={className}
      />
    );
  }
  if (profileUrl) {
    return (
      <a
        href={profileUrl}
        target="_blank"
        rel="noreferrer"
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
