import {
  CONTRIBUTORS,
  contributorAcceptedEntryRole,
  contributorReviewedEntry,
  getContributor,
  type ContributorAcceptedEntryRole,
} from "@/data/contributors";
import { ENTRIES } from "@/data/entries";
import { categoryBreakdown } from "@/lib/contributor-category-breakdown-lib";
import { contributorCardSummary, submitterAttribution } from "@/lib/contributor-profile-summary";
import { installRiskLevel } from "@/lib/trust-lib";
import type { Entry } from "@/types/registry";

/** What the index of the contributors shows, those with the most entries first. */
export function contributorIndexPage() {
  return {
    topBio: CONTRIBUTORS[0]?.bio,
    contributors: CONTRIBUTORS.map((contributor) => ({
      slug: contributor.slug,
      handle: contributor.handle,
      name: contributor.name,
      github: contributor.github,
      acceptedCount: contributor.acceptedCount,
      summary: contributorCardSummary(contributor),
    })),
  };
}

export type ContributorIndexData = ReturnType<typeof contributorIndexPage>;

export type ContributionRole = ContributorAcceptedEntryRole | "reviewed";

function contribution(entry: Entry, role: ContributionRole) {
  return {
    role,
    category: entry.category,
    slug: entry.slug,
    title: entry.title,
    description: entry.description,
    author: entry.author,
    trust: entry.trust,
    source: entry.source,
    risk: installRiskLevel(entry),
    safetyNotes: Boolean(entry.safetyNotes || entry.safetyNotesList?.length),
    privacyNotes: Boolean(entry.privacyNotes || entry.privacyNotesList?.length),
    submitter: submitterAttribution(entry),
    submittedAt: entry.submittedAt,
    reviewedBy: entry.reviewedBy,
    reviewedAt: entry.reviewedAt,
    sourceSubmissionUrl: entry.sourceSubmissionUrl,
    importPrUrl: entry.importPrUrl,
    sourceUrl: entry.sourceUrl,
  };
}

export type Contribution = ReturnType<typeof contribution>;

/** How many others a contributor's page links, half of them before and half after. */
const NEIGHBOURS = 24;

/** What the page of a contributor shows, or undefined for an unknown one. */
export function contributorPage(slug: string) {
  const contributor = getContributor(slug);
  if (!contributor) return undefined;
  const accepted = ENTRIES.flatMap((entry) => {
    const role = contributorAcceptedEntryRole(contributor, entry);
    return role ? [{ entry, role }] : [];
  });
  const position = CONTRIBUTORS.findIndex((other) => other.slug === slug);
  const first = Math.min(position - NEIGHBOURS / 2, CONTRIBUTORS.length - NEIGHBOURS - 1);
  return {
    contributor,
    contributorCount: CONTRIBUTORS.length,
    categories: categoryBreakdown(accepted.map(({ entry }) => entry)),
    accepted: accepted.map(({ entry, role }) => contribution(entry, role)),
    reviewed: ENTRIES.filter((entry) => contributorReviewedEntry(contributor, entry)).map((entry) =>
      contribution(entry, "reviewed"),
    ),
    neighbours: CONTRIBUTORS.slice(Math.max(first, 0))
      .slice(0, NEIGHBOURS + 1)
      .filter((other) => other.slug !== slug)
      .map((other) => ({ slug: other.slug, handle: other.handle })),
  };
}

export type ContributorData = NonNullable<ReturnType<typeof contributorPage>>;
