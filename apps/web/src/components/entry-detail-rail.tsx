import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { DossierTOC } from "@/components/dossier-toc";
import { ProvenanceBlock } from "@/components/provenance-block";
import type { Entry } from "@/types/registry";
import type {
  EntryQuickLink,
  EntryReadinessRow,
  EntryTocItem,
} from "@/lib/entry-detail-sidebar-lib";
import { EntryDetailQuickLinks } from "@/components/entry-detail-quick-links";
import { EntryDetailReadinessPanel } from "@/components/entry-detail-readiness";
import { SponsorRail } from "@/components/sponsor-strip";

export function EntryDetailRail({
  entry,
  authorSlug,
  submitterSlug,
  tocItems,
  quickLinks,
  readinessRows,
  className,
  children,
}: {
  entry: Entry;
  authorSlug?: string;
  submitterSlug?: string;
  tocItems: EntryTocItem[];
  quickLinks?: EntryQuickLink[];
  readinessRows?: EntryReadinessRow[];
  className?: string;
  children?: ReactNode;
}) {
  return (
    <aside className={className ?? "space-y-6"}>
      {children}
      {readinessRows && readinessRows.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <EntryDetailReadinessPanel
            rows={readinessRows}
            category={entry.category}
            slug={entry.slug}
            className="border-t-0"
          />
        </div>
      ) : null}
      {quickLinks && quickLinks.length > 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="eyebrow mb-2">Resource links</div>
          <EntryDetailQuickLinks entry={entry} links={quickLinks} className="mt-0" />
        </div>
      ) : null}
      <ProvenanceBlock entry={entry} authorSlug={authorSlug} submitterSlug={submitterSlug} />
      <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
        HeyClaude reviews metadata, provenance, and surface-level safety. We don't scan for malware.
        Always read the source before installing tools that touch your filesystem, network, or
        credentials.
      </div>
      <Link
        to="/advertise"
        data-sponsor-surface="entry"
        className="block text-xs text-ink-muted underline underline-offset-4 hover:text-ink"
      >
        Explore HeyClaude sponsorship
      </Link>
      {/* Last in the column: whatever follows a sticky block scrolls underneath it.
          The offset clears the site header and the entry's own sticky bar. */}
      <div className="hidden space-y-6 lg:sticky lg:top-40 lg:block">
        <DossierTOC entry={entry} items={tocItems} />
        <SponsorRail compact />
      </div>
    </aside>
  );
}
