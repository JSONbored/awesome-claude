import { TRUST_LABEL, type Entry } from "@/types/registry";
import type { InstallRisk } from "@/lib/trust";
import type { EntryReadinessRowId } from "@/lib/entry-readiness-cta-events-lib";
import { sourceLink } from "@/lib/source-citations-lib";

export type EntryReadinessRow = {
  id: EntryReadinessRowId;
  label: string;
  value: string;
  ok: boolean;
  /** In-page section id to scroll to when the row is activated. */
  scrollTargetId: string;
};

export type EntryQuickLink = {
  id: string;
  label: string;
  href?: string;
  to?: string;
  external?: boolean;
};

export function entryReadinessRows(entry: Entry): EntryReadinessRow[] {
  const hasPrivacy = Boolean(entry.privacyNotes || entry.privacyNotesList?.length);
  const rows: EntryReadinessRow[] = [
    {
      id: "trust",
      label: "Trust",
      value: TRUST_LABEL[entry.trust],
      ok: entry.trust === "trusted",
      scrollTargetId: "citation-facts",
    },
    {
      id: "source",
      label: "Source",
      value: entry.source,
      ok: entry.source !== "unverified",
      scrollTargetId: "citations",
    },
    {
      id: "safety",
      label: "Safety notes",
      value: entry.safetyNotes ? "Present" : "Missing",
      ok: Boolean(entry.safetyNotes),
      scrollTargetId: "safety",
    },
    {
      id: "privacy",
      label: "Privacy notes",
      value: hasPrivacy ? "Present" : "Missing",
      ok: hasPrivacy,
      scrollTargetId: "privacy",
    },
  ];
  // Shown only when true: a "Reviewed: No" on nearly every entry reads as a failed check.
  if (entry.reviewed) {
    rows.push({
      id: "reviewed",
      label: "Reviewed",
      value: "Yes",
      ok: true,
      scrollTargetId: "about",
    });
  }
  return rows;
}

export function entryQuickLinks(entry: Entry): EntryQuickLink[] {
  const links: EntryQuickLink[] = [];
  if (entry.docsUrl) {
    links.push({
      id: "docs",
      label: "Documentation",
      href: entry.docsUrl,
      external: true,
    });
  }
  const source = sourceLink(entry);
  if (source) links.push({ id: "source", ...source, external: true });
  links.push({
    id: "registry-json",
    label: "Registry JSON · LLM text",
    to: "/browse",
  });
  return links;
}

export type EntryTocItem = {
  id: string;
  label: string;
};

export function buildEntryTocItems(input: {
  risk: InstallRisk;
  hasTools?: boolean;
  hasSafetyNotes: boolean;
  hasPrivacyNotes: boolean;
  hasPrerequisites: boolean;
  hasSchema: boolean;
  hasFaq?: boolean;
  hasAlternatives: boolean;
  hasRelated: boolean;
  hasGuides: boolean;
}): EntryTocItem[] {
  const items: EntryTocItem[] = [];
  if (input.risk === "high") items.push({ id: "risk-callout", label: "Install risk" });
  items.push({ id: "about", label: "About this resource" });
  if (input.hasTools) items.push({ id: "tools", label: "Tools" });
  if (input.hasSafetyNotes) items.push({ id: "safety", label: "Safety notes" });
  if (input.hasPrivacyNotes) items.push({ id: "privacy", label: "Privacy notes" });
  if (input.hasPrerequisites) items.push({ id: "prerequisites", label: "Prerequisites" });
  if (input.hasFaq) items.push({ id: "faq", label: "Frequently asked" });
  items.push({ id: "citation-facts", label: "Citation facts" });
  items.push({ id: "citations", label: "Source citations" });
  if (input.hasAlternatives) items.push({ id: "compare", label: "How it compares" });
  if (input.hasRelated) items.push({ id: "related", label: "Related" });
  if (input.hasGuides) items.push({ id: "guides", label: "Related guides" });
  if (input.hasSchema) items.push({ id: "schema", label: "Schema details" });
  items.push({ id: "badge", label: "Add a badge" });
  // One entry for the collapsed decision aids, not one per panel.
  items.push({ id: "analysis", label: "Adoption analysis" });
  items.push({ id: "signals", label: "Signals" });
  return items;
}
