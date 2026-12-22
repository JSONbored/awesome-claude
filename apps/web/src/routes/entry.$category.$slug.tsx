import { McpConnectLink } from "@/components/mcp-connect-link";
import { AgentReference } from "@/components/agent-reference";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  ListChecks,
  Sparkles,
  Star,
  FileText,
  OctagonX,
  Package,
  Terminal,
  Layers,
  BadgeCheck,
  Globe2,
  ArrowLeft,
  Wrench,
} from "lucide-react";
import { readEntryPage } from "@/lib/directory-navigation";
import type { EntryPageContext } from "@/data/entry-page-context";
import type { resolveEntryPageCards } from "@/data/entry-page-cards";
import { getEntryRedirectTarget, isRetiredEntry } from "@/lib/entry-redirects";
import { entryRef } from "@/lib/entry-identity";
import { LinkedEntryAuthor } from "@/components/linked-entry-author";
import { EntrySponsorLabel, EntrySponsorNotice } from "@/components/entry-sponsor";
import { useEntrySponsor } from "@/lib/sponsor-placement";
import {
  CategoryPill,
  PlatformChip,
  SourceBadge,
  InstallRiskBadge,
  NotesPresenceChips,
} from "@/components/badges";
import { TrustDrilldown } from "@/components/trust-drilldown";
import { WatchButton } from "@/components/watch-button";
import { CopyButton } from "@/components/copy-button";
import { ResourceCard } from "@/components/resource-card";
import { ListingFlag } from "@/components/listing-flag";
import { resourceCardFlag, resourceCardSummaryParts } from "@/lib/resource-card-summary-lib";
import { formatCompact } from "@/lib/format";
import { ComparisonTable } from "@/components/comparison-table";
import { buildEntryJsonLd } from "@heyclaude/registry";
import { commandFilePath } from "@heyclaude/registry/presentation";
import { EntryInstallCli } from "@/components/entry-install-cli";
import { ArchivedNotice } from "@/components/archived-notice";
import { ServerCheckLabel, ServerTools } from "@/components/server-tools";
import { EntryPluginInstall } from "@/components/entry-plugin-install";
import { stringifyJsonLd } from "@/lib/json-ld";
import { entryBreadcrumbJsonLd } from "@/lib/entry-breadcrumb-jsonld-lib";
import { entryWebPageDateModified, entryWebPageJsonLd } from "@/lib/entry-webpage-jsonld-lib";
import { licenseSummary } from "@/lib/entry-license-lib";
import { folderLicense, repoLicenseLabel } from "@/lib/repo-license-lib";
import { buildEntryFaq } from "@/lib/entry-faq-lib";
import { faqPageJsonLd } from "@/lib/faq-page-jsonld-lib";
import { hasSchemaDetails } from "@/lib/entry-schema-details-lib";
import { booleanLabel } from "@/lib/boolean-label-lib";
import { absoluteUrl, entrySearchMetadata } from "@/lib/seo";
import { categoryLabels, categoryUsageHints, siteConfig } from "@/lib/site";
import { tagSlug } from "@/lib/tags-lib";
// (HoverChevrons removed — related uses static grid)
import { ShareMenu } from "@/components/share-menu";
import type { TocItem } from "@/components/dossier-toc";
import { EntryDetailRail } from "@/components/entry-detail-rail";
import { EntryFacets } from "@/components/entry-facets";
import { HarnessBadge } from "@/components/harness-badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NewsletterInline } from "@/components/newsletter-inline";
import { SourceCitations } from "@/components/source-citations";
import { CitationFacts } from "@/components/citation-facts";
import { StickyMetaBar } from "@/components/sticky-meta-bar";
import { EntryDetailCommandCenter } from "@/components/entry-detail-command-center";
import { EntryDetailMobileActionBar } from "@/components/entry-detail-mobile-action-bar";
import { EntrySignalsPanel } from "@/components/entry-signals-panel";
import { EntryActivityPanel } from "@/components/entry-activity-panel";
import { EntryDetailDecisionPlaybook } from "@/components/entry-detail-decision-playbook";
import { EntryDecisionTimelinePanel } from "@/components/entry-decision-timeline-panel";
import { EntryBrandMark } from "@/components/entry-brand-mark";
import { EntryAdoptionPlanPanel } from "@/components/entry-adoption-plan-panel";
import { EntryEvidenceReadinessMatrix } from "@/components/entry-evidence-readiness-matrix";
import { EntryCompareBenchmarkPanel } from "@/components/entry-compare-benchmark-panel";
import { EntryPrerequisiteReadinessPanel } from "@/components/entry-prerequisite-readiness-panel";
import { EntrySafetySurfacePanel } from "@/components/entry-safety-surface-panel";
import { EntrySetupSnapshotPanel } from "@/components/entry-setup-snapshot-panel";
import { PLATFORM_SUPPORT_LABEL, type Entry } from "@/types/registry";
import { buildEntryTocItems } from "@/lib/entry-detail-sidebar-lib";
import { installRiskLevel, INSTALL_RISK_LABEL, INSTALL_RISK_DETAIL } from "@/lib/trust";
import { Fragment, useEffect, useMemo, useState, useCallback } from "react";
import { toast } from "sonner";
import { useRecents } from "@/lib/recents";
import { useCompare, useIsCompared } from "@/lib/compare";
import { serializeCompareItems } from "@/lib/compare-selection";
import { trackEvent, outboundHost } from "@/lib/analytics";
import {
  badgeChromeCategoryAnalyticsData,
  badgeChromeCategoryAnalyticsEvent,
  badgeChromeInstallRiskAnalyticsData,
  badgeChromeInstallRiskAnalyticsEvent,
  badgeChromeNotesAnalyticsData,
  badgeChromeNotesAnalyticsEvent,
  badgeChromeSourceAnalyticsData,
  badgeChromeSourceAnalyticsEvent,
} from "@/lib/badge-chrome-cta-events";
import {
  DOSSIER_TOC_CONTENT_OUTLINE_SURFACE,
  dossierTocSectionAnalyticsData,
  dossierTocSectionAnalyticsEvent,
} from "@/lib/dossier-toc-cta-events";
import {
  entryDetailCategoryHubAnalyticsData,
  entryDetailCategoryHubAnalyticsEvent,
  entryDetailCategoryHubDestination,
  entryDetailTagAnalyticsData,
  entryDetailTagAnalyticsEvent,
  entryDetailTagSelectDestination,
} from "@/lib/entry-detail-tag-cta-events";
import {
  ENTRY_DETAIL_DECISION_PLAYBOOK_SURFACE,
  entryDetailCompareAnalyticsData,
  entryDetailCompareAnalyticsEvent,
  entryDetailCompareFullAnalyticsData,
  entryDetailCompareFullAnalyticsEvent,
  entryDetailCompareOpenTrayAnalyticsData,
  entryDetailCompareOpenTrayAnalyticsEvent,
  entryDetailCompareToastOpenAnalyticsData,
  entryDetailCompareToastOpenAnalyticsEvent,
  entryDetailCopyTabSelectAnalyticsData,
  entryDetailCopyTabSelectAnalyticsEvent,
  entryDetailMobileCompareAnalyticsData,
  entryDetailMobileCompareAnalyticsEvent,
  entryDetailMobileCompareToastOpenAnalyticsData,
  entryDetailMobileCompareToastOpenAnalyticsEvent,
  entryDetailPlaybookActionAnalyticsData,
  entryDetailPlaybookActionAnalyticsEvent,
  entryDetailCitationPlainTextAnalyticsData,
  entryDetailCitationPlainTextAnalyticsEvent,
  entryDetailCodeDisclosureAnalyticsData,
  entryDetailCodeDisclosureAnalyticsEvent,
  entryDetailSchemaLinkAnalyticsData,
  entryDetailSchemaLinkAnalyticsEvent,
  type EntryDetailCodeDisclosureKind,
} from "@/lib/entry-detail-cta-events";
import {
  detailDecisionPresetAnalyticsData,
  detailDecisionPresetAnalyticsEvent,
} from "@/lib/entry-detail-decision-preset-cta-events";
import {
  entryDetailBadgeCopyAnalyticsData,
  entryDetailBadgeCopyAnalyticsEvent,
  entryDetailBadgePreviewAnalyticsData,
  entryDetailBadgePreviewAnalyticsEvent,
} from "@/lib/entry-detail-badge-cta-events";
import {
  ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_COMPARE,
  ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_FEATURED,
  entryDetailCompareEgressAnalyticsData,
  entryDetailCompareEgressAnalyticsEvent,
  entryDetailCompareEgressDestination,
  type EntryDetailCompareEgressLinkKind,
  type EntryDetailCompareEgressSurface,
} from "@/lib/entry-detail-compare-egress-cta-events";
import {
  entryDetailCollectionEntryAnalyticsData,
  entryDetailCollectionEntryAnalyticsEvent,
  entryDetailCollectionEntryDestination,
} from "@/lib/entry-detail-collection-cta-events";
import { resourceCardCompareFullMessage } from "@/lib/resource-card-compare-ui";
import { useCopyPref, useHarnessPref, type CopyVariant } from "@/lib/dossier-prefs";
import { variantsForEntry } from "@/components/copy-segmented";
import type { Harness } from "@/types/registry";
import { cn } from "@/lib/utils";
import { entryAdoptionPlanState, type AdoptionPlanPresetId } from "@/lib/entry-adoption-plan";
import { entryPrerequisiteReadinessState } from "@/lib/entry-prerequisite-readiness";
import { entrySafetySurfaceState } from "@/lib/entry-safety-surface";
import { entryDetailDecisionPlaybookState } from "@/lib/entry-detail-decision-playbook";
import {
  entryEvidenceReadinessMatrixState,
  type EvidenceMatrixPresetId,
} from "@/lib/entry-evidence-readiness-matrix";
import {
  entryDecisionTimelineState,
  type DecisionTimelinePresetId,
} from "@/lib/entry-decision-timeline";
import {
  entryCompareBenchmarkState,
  type CompareBenchmarkPresetId,
} from "@/lib/entry-compare-benchmark";

const loadFullEntry = createServerFn({ method: "GET" })
  .validator(z.object({ category: z.string().min(1), slug: z.string().min(1) }))
  .handler(async ({ data }) => {
    const { getEntry, loadJsonDataFile } = await import("@/lib/content.server");
    const { renderMarkdown } = await import("@/lib/detail-assembly");
    const { buildEntry } = await import("@/data/entry-normalize");
    const { resolveEntryPageCards } = await import("@/data/entry-page-cards");
    const entry = await getEntry(data.category, data.slug);
    if (!entry) return null;

    const [bodyHtml, sections, context] = await Promise.all([
      entry.body ? renderMarkdown(entry.body) : Promise.resolve(undefined),
      Promise.all(
        (entry.sections ?? []).map(async (section) => ({
          ...section,
          html: section.markdown ? await renderMarkdown(section.markdown) : undefined,
        })),
      ),
      loadJsonDataFile<EntryPageContext>(`entry-context/${entryRef(entry)}.json`).catch(
        async () => {
          const { buildEntryPageContext } = await import("@/data/entry-page-context");
          return buildEntryPageContext(buildEntry(entry));
        },
      ),
    ]);

    return {
      entry: buildEntry({ ...entry, bodyHtml, sections }),
      context,
      cards: resolveEntryPageCards(context),
    };
  });

// Entry JSON-LD is generated by the registry's canonical `buildEntryJsonLd`
// (packages/registry/src/seo.js) so the page can't drift from the shared type
// policy (guides -> TechArticle, code-like -> SoftwareSourceCode, else
// CreativeWork) or the generated-artifact schema. That helper only emits
// visible, source-backed fields and never fabricates ratings/reviews/scores;
// see tests/seo-jsonld.test.ts.
const entryJsonLd = (e: Entry) =>
  buildEntryJsonLd(e as Parameters<typeof buildEntryJsonLd>[0], {
    siteUrl: siteConfig.url,
  });

export const Route = createFileRoute("/entry/$category/$slug")({
  loader: async ({ params }) => {
    if (typeof window !== "undefined" && isRetiredEntry(params.category, params.slug)) {
      throw redirect({
        href: "/entry/" + params.category + "/" + params.slug,
        reloadDocument: true,
        replace: true,
      });
    }
    // Consolidated/removed entries 301 to their surviving canonical page so the
    // old URL keeps its SEO signal instead of 404ing.
    const consolidated = getEntryRedirectTarget(params.category, params.slug);
    if (consolidated) {
      throw redirect({
        to: "/entry/$category/$slug",
        params: consolidated,
        replace: true,
        statusCode: 301,
      });
    }
    if (typeof window !== "undefined") {
      const page = await readEntryPage(params.category, params.slug);
      if (page) return page;
    }
    const fullPage = await loadFullEntry({
      data: { category: params.category, slug: params.slug },
    }).catch(() => null);
    if (fullPage) return fullPage;
    // Keep the catalog fallback for requests that cannot load the detailed artifact.
    const [{ getEntry }, { buildEntryPageContext }, { resolveEntryPageCards }] = await Promise.all([
      import("@/data/search"),
      import("@/data/entry-page-context"),
      import("@/data/entry-page-cards"),
    ]);
    const entry = getEntry(params.category, params.slug);
    if (!entry) throw notFound();
    const context = buildEntryPageContext(entry);
    return { entry, context, cards: resolveEntryPageCards(context) };
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return { meta: [] };
    const e = loaderData.entry;
    const path = `/entry/${params.category}/${params.slug}`;
    const url = absoluteUrl(path);
    const freshEntry = { ...e, ...loaderData.context.dates };
    const ld = entryWebPageJsonLd(freshEntry, url);
    const modifiedTime = entryWebPageDateModified(freshEntry);
    const breadcrumbs = entryBreadcrumbJsonLd(e, url, absoluteUrl);
    // Same buildEntryFaq(e) pairs the Dossier renders, so the schema and the
    // visible <dl> can never disagree.
    const faqs = buildEntryFaq(e);
    const ogUrl = absoluteUrl(`/og/${params.category}/${params.slug}`);
    const ogTitle = `${e.title} — HeyClaude`;
    const { title, description: metaDescription } = entrySearchMetadata(e);
    return {
      meta: [
        { title: `${title} — HeyClaude` },
        { name: "description", content: metaDescription },
        // robotsIndex:false entries are already dropped from the sitemap
        // (isSitemapIndexableEntry); emit the matching noindex on the detail
        // page itself so the opt-out also holds for crawlers arriving via
        // internal links or backlinks — same pattern as the thin-content
        // guards in tags.$tag.tsx and for.$platform.$category.tsx.
        ...(e.robotsIndex === false ? [{ name: "robots", content: "noindex, follow" }] : []),
        { property: "og:title", content: ogTitle },
        { property: "og:description", content: metaDescription },
        { property: "og:url", content: url },
        { property: "og:type", content: "article" },
        { property: "og:image", content: ogUrl },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "article:published_time", content: e.dateAdded },
        { property: "article:modified_time", content: modifiedTime },
        ...(e.author ? [{ property: "article:author", content: e.author }] : []),
        { property: "article:section", content: e.category },
        ...(e.tags ?? []).map((tag) => ({ property: "article:tag", content: tag })),
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: ogTitle },
        { name: "twitter:description", content: metaDescription },
        { name: "twitter:image", content: ogUrl },
      ],
      links: [
        { rel: "canonical", href: url },
        {
          rel: "alternate",
          type: "text/plain",
          href: absoluteUrl(`/${params.category}/${params.slug}/llms.txt`),
          title: "This entry as plain text",
        },
      ],
      scripts: [
        { type: "application/ld+json", children: stringifyJsonLd(ld) },
        { type: "application/ld+json", children: stringifyJsonLd(breadcrumbs) },
        // freshEntry, not e: the normalized entry drops the raw freshness
        // dates, so the entry node's dateModified fell back to dateAdded while
        // the WebPage node beside it carried the fresh date. Both nodes take
        // modifiedTime, so they agree even when a freshness date fails to parse.
        {
          type: "application/ld+json",
          children: stringifyJsonLd({ ...entryJsonLd(freshEntry), dateModified: modifiedTime }),
        },
        ...(faqs.length > 0
          ? [{ type: "application/ld+json", children: stringifyJsonLd(faqPageJsonLd(faqs)) }]
          : []),
      ],
    };
  },
  component: Dossier,
});

const RELATION_LABELS: Record<string, string> = {
  alternative: "Alternatives",
  "works-with": "Works with",
  complementary: "Complementary",
  extends: "Extends",
  prerequisite: "Prerequisites",
  "same-project": "Same project",
  "same-ecosystem": "Same ecosystem",
  "collection-member": "In the same collection",
  related: "Related",
};

function Dossier() {
  const { entry, context, cards } = Route.useLoaderData() as {
    entry: Entry;
    context: EntryPageContext;
    cards: ReturnType<typeof resolveEntryPageCards>;
  };
  const {
    relatedRefs,
    groups: relGroups,
    alternativeRefs,
    guideRefs,
    comparedIn,
    featuredIn,
    attribution,
    provenanceSubmitter,
    compareUi,
  } = context;
  const alternatives = alternativeRefs.map((ref) => cards[ref].entry);
  const {
    dossierUi: dossierCompareUi,
    featuredUi,
    hasFeaturedLinks,
    showDossierCompareSection,
  } = compareUi;
  const sponsor = useEntrySponsor(entry.category, entry.slug);
  const recents = useRecents();
  useEffect(() => {
    recents.pushEntry({ category: entry.category, slug: entry.slug, title: entry.title });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.category, entry.slug]);
  const extraHarnesses = (entry.harness ?? []).filter((h) => !entry.platforms.includes(h));
  const harnessAvailable = useMemo<Harness[]>(
    () => (entry.harnessVariants ? (Object.keys(entry.harnessVariants) as Harness[]) : []),
    [entry.harnessVariants],
  );
  const [harness, setHarness] = useHarnessPref(entry.category, entry.slug, harnessAvailable);
  const liveVariants = useMemo(() => variantsForEntry(entry, harness), [entry, harness]);
  const firstAvailable: CopyVariant = liveVariants.find((v) => v.value)?.id ?? "install";
  const [pref, setPref] = useCopyPref();
  const variantHas = (v: CopyVariant) => !!liveVariants.find((x) => x.id === v)?.value;
  const tab: CopyVariant = pref && variantHas(pref) ? pref : firstAvailable;
  const onTabChange = useCallback(
    (v: CopyVariant) => {
      if (v === tab) return;
      trackEvent(
        entryDetailCopyTabSelectAnalyticsEvent(),
        entryDetailCopyTabSelectAnalyticsData(entry.category, entry.slug, v),
      );
      setPref(v);
    },
    [entry.category, entry.slug, setPref, tab],
  );

  const tabPayload = liveVariants.find((v) => v.id === tab)?.value;

  const compare = useCompare();
  const [adoptionPreset, setAdoptionPreset] = useState<AdoptionPlanPresetId>("balanced-rollout");
  const [evidencePreset, setEvidencePreset] = useState<EvidenceMatrixPresetId>("balanced");
  const [timelinePreset, setTimelinePreset] = useState<DecisionTimelinePresetId>("balanced");
  const [benchmarkPreset, setBenchmarkPreset] = useState<CompareBenchmarkPresetId>("balanced");
  const inCompare = useIsCompared(entry);
  const onToggleCompare = useCallback(() => {
    const wasIn = inCompare;
    const changed = compare.toggle(entry);
    if (!changed) {
      toast.error(resourceCardCompareFullMessage());
      return;
    }
    trackEvent(entryDetailCompareAnalyticsEvent(!wasIn), {
      ...entryDetailCompareAnalyticsData(entry.category, entry.slug),
      compareCount: wasIn ? Math.max(0, compare.items.length - 1) : compare.items.length + 1,
    });
    if (wasIn) {
      toast(`Removed “${entry.title}” from compare`);
    } else {
      const compareCount = compare.items.length + 1;
      toast.success("Added to compare", {
        action: {
          label: "View",
          onClick: () => {
            compare.setOpen(true);
            trackEvent(
              entryDetailCompareToastOpenAnalyticsEvent(),
              entryDetailCompareToastOpenAnalyticsData(entry.category, entry.slug, compareCount),
            );
          },
        },
      });
    }
  }, [compare, entry, inCompare]);
  const onMobileToggleCompare = useCallback(() => {
    const wasIn = inCompare;
    const changed = compare.toggle(entry);
    if (!changed) {
      toast.error(resourceCardCompareFullMessage());
      return;
    }
    trackEvent(entryDetailMobileCompareAnalyticsEvent(!wasIn), {
      ...entryDetailMobileCompareAnalyticsData(
        entry.category,
        entry.slug,
        wasIn ? Math.max(0, compare.items.length - 1) : compare.items.length + 1,
      ),
    });
    if (wasIn) {
      toast(`Removed “${entry.title}” from compare`);
    } else {
      const compareCount = compare.items.length + 1;
      toast.success("Added to compare", {
        action: {
          label: "View",
          onClick: () => {
            compare.setOpen(true);
            trackEvent(
              entryDetailMobileCompareToastOpenAnalyticsEvent(),
              entryDetailMobileCompareToastOpenAnalyticsData(
                entry.category,
                entry.slug,
                compareCount,
              ),
            );
          },
        },
      });
    }
  }, [compare, entry, inCompare]);
  const onOpenCompare = useCallback(() => {
    compare.setOpen(true);
    trackEvent(
      entryDetailCompareOpenTrayAnalyticsEvent(),
      entryDetailCompareOpenTrayAnalyticsData(entry.category, entry.slug, compare.items.length),
    );
  }, [compare, entry.category, entry.slug]);

  const onOpenFullCompare = useCallback(() => {
    trackEvent(entryDetailCompareFullAnalyticsEvent(), {
      ...entryDetailCompareFullAnalyticsData(entry.category, entry.slug, compare.items.length),
    });
  }, [compare.items.length, entry.category, entry.slug]);

  const trackCompareEgress = useCallback(
    (
      surface: EntryDetailCompareEgressSurface,
      linkKind: EntryDetailCompareEgressLinkKind,
      refCount: number,
      hasInteractive: boolean,
    ) => {
      trackEvent(
        entryDetailCompareEgressAnalyticsEvent(),
        entryDetailCompareEgressAnalyticsData(
          entry.category,
          entry.slug,
          surface,
          linkKind,
          refCount,
          hasInteractive,
        ),
      );
    },
    [entry.category, entry.slug],
  );

  const compareIds = useMemo(() => serializeCompareItems(compare.items), [compare.items]);
  const onPlaybookAction = useCallback(
    (actionId: string, meta?: { adding?: boolean }) => {
      trackEvent(entryDetailPlaybookActionAnalyticsEvent(actionId), {
        ...entryDetailPlaybookActionAnalyticsData(
          entry.category,
          entry.slug,
          actionId,
          compare.items.length,
          meta?.adding,
        ),
      });
    },
    [compare.items.length, entry.category, entry.slug],
  );
  const onPlaybookToggleCompare = useCallback((): boolean | undefined => {
    const wasIn = inCompare;
    const changed = compare.toggle(entry);
    if (!changed) {
      toast.error(resourceCardCompareFullMessage());
      return undefined;
    }
    const adding = !wasIn;
    const compareCount = wasIn ? Math.max(0, compare.items.length - 1) : compare.items.length + 1;
    trackEvent(entryDetailCompareAnalyticsEvent(adding), {
      ...entryDetailCompareAnalyticsData(
        entry.category,
        entry.slug,
        ENTRY_DETAIL_DECISION_PLAYBOOK_SURFACE,
      ),
      compareCount,
    });
    if (wasIn) {
      toast(`Removed “${entry.title}” from compare`);
    } else {
      toast.success("Added to compare", {
        action: {
          label: "View",
          onClick: () => {
            compare.setOpen(true);
            trackEvent(
              entryDetailCompareToastOpenAnalyticsEvent(),
              entryDetailCompareToastOpenAnalyticsData(
                entry.category,
                entry.slug,
                compareCount,
                ENTRY_DETAIL_DECISION_PLAYBOOK_SURFACE,
              ),
            );
          },
        },
      });
    }
    return adding;
  }, [compare, entry, inCompare]);
  const onPlaybookOpenCompareTray = useCallback(() => {
    compare.setOpen(true);
    trackEvent(
      entryDetailCompareOpenTrayAnalyticsEvent(),
      entryDetailCompareOpenTrayAnalyticsData(
        entry.category,
        entry.slug,
        compare.items.length,
        ENTRY_DETAIL_DECISION_PLAYBOOK_SURFACE,
      ),
    );
  }, [compare, entry.category, entry.slug]);
  const onAdoptionPresetSelect = useCallback(
    (preset: AdoptionPlanPresetId) => {
      if (preset === adoptionPreset) return;
      trackEvent(
        detailDecisionPresetAnalyticsEvent(),
        detailDecisionPresetAnalyticsData(entry.category, entry.slug, "adoption-plan", preset),
      );
      setAdoptionPreset(preset);
    },
    [adoptionPreset, entry.category, entry.slug],
  );
  const onEvidencePresetSelect = useCallback(
    (preset: EvidenceMatrixPresetId) => {
      if (preset === evidencePreset) return;
      trackEvent(
        detailDecisionPresetAnalyticsEvent(),
        detailDecisionPresetAnalyticsData(entry.category, entry.slug, "evidence-matrix", preset),
      );
      setEvidencePreset(preset);
    },
    [entry.category, entry.slug, evidencePreset],
  );
  const onTimelinePresetSelect = useCallback(
    (preset: DecisionTimelinePresetId) => {
      if (preset === timelinePreset) return;
      trackEvent(
        detailDecisionPresetAnalyticsEvent(),
        detailDecisionPresetAnalyticsData(entry.category, entry.slug, "decision-timeline", preset),
      );
      setTimelinePreset(preset);
    },
    [entry.category, entry.slug, timelinePreset],
  );
  const onBenchmarkPresetSelect = useCallback(
    (preset: CompareBenchmarkPresetId) => {
      if (preset === benchmarkPreset) return;
      trackEvent(
        detailDecisionPresetAnalyticsEvent(),
        detailDecisionPresetAnalyticsData(entry.category, entry.slug, "compare-benchmark", preset),
      );
      setBenchmarkPreset(preset);
    },
    [benchmarkPreset, entry.category, entry.slug],
  );

  const risk = installRiskLevel(entry);
  const hasSchema = hasSchemaDetails(entry);
  // The same pairs head() turns into FAQPage JSON-LD.
  const faqs = useMemo(() => buildEntryFaq(entry), [entry]);

  const tocItems = useMemo<TocItem[]>(
    () =>
      buildEntryTocItems({
        risk,
        hasTools: Boolean(entry.serverCheck?.tools),
        hasSafetyNotes: Boolean(entry.safetyNotes),
        hasPrivacyNotes: Boolean(entry.privacyNotes),
        hasPrerequisites: Boolean(entry.prerequisites?.length),
        hasSchema,
        hasFaq: faqs.length > 0,
        hasAlternatives: alternatives.length > 0,
        hasRelated: relatedRefs.length > 0,
        hasGuides: guideRefs.length > 0,
      }),
    [
      risk,
      entry.serverCheck,
      entry.safetyNotes,
      entry.privacyNotes,
      entry.prerequisites,
      hasSchema,
      faqs.length,
      alternatives.length,
      relatedRefs.length,
      guideRefs.length,
    ],
  );
  const prerequisiteReadiness = useMemo(() => entryPrerequisiteReadinessState(entry), [entry]);
  const safetySurface = useMemo(() => entrySafetySurfaceState(entry), [entry]);
  const adoptionPlan = useMemo(
    () => entryAdoptionPlanState(entry, adoptionPreset, compare.items),
    [entry, adoptionPreset, compare.items],
  );
  const decisionPlaybook = useMemo(
    () => entryDetailDecisionPlaybookState(entry, compare.items),
    [entry, compare.items],
  );
  const evidenceMatrix = useMemo(
    () => entryEvidenceReadinessMatrixState(entry, evidencePreset, compare.items),
    [entry, evidencePreset, compare.items],
  );
  const decisionTimeline = useMemo(
    () => entryDecisionTimelineState(entry, timelinePreset, compare.items),
    [entry, timelinePreset, compare.items],
  );
  const compareBenchmark = useMemo(
    () => entryCompareBenchmarkState(entry, benchmarkPreset, compare.items),
    [entry, benchmarkPreset, compare.items],
  );
  const entryUrl = `/entry/${entry.category}/${entry.slug}`;
  const licenses = licenseSummary(entry);
  // The date the page's JSON-LD carries as dateModified.
  const updated = entryWebPageDateModified({ ...entry, ...context.dates }).slice(0, 10);
  const headerSummary = resourceCardSummaryParts(entry, { showCategory: false });
  const headerFlag = resourceCardFlag(entry);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      <StickyMetaBar entry={entry} watchSentinelId="dossier-header-sentinel" />
      {/* The trail ends at the category: the title is the heading right below it. */}
      <Breadcrumbs
        home
        markLastAsCurrent={false}
        items={[
          { label: "Directory", to: "/browse" },
          {
            label: categoryLabels[entry.category] ?? entry.category,
            to: "/$category",
            params: { category: entry.category },
          },
        ]}
      />

      {/* Header */}
      {/*
        One grid, so the body starts beside the command center instead of under it. DOM order is
        header, command center, body, rail (the phone order); on lg the command center spans the
        header's and body's first rows, and the rail starts below it.
      */}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_auto_1fr]">
        {/*
          Below lg the header and the command center dissolve into this grid (display: contents)
          so their parts can be ordered: header, install block, write-up, then the secondary
          panels. Phones also keep only the watch and share buttons from the badge row, under
          the description.
        */}
        <header className="contents min-w-0 lg:col-start-1 lg:row-start-1 lg:block lg:border-b lg:border-border lg:pb-8">
          <div className="flex flex-wrap items-center gap-2 max-sm:order-1 max-sm:mt-4">
            <div className="hidden sm:contents">
              <CategoryPill
                asLink
                category={entry.category}
                onNavigate={() =>
                  trackEvent(
                    badgeChromeCategoryAnalyticsEvent(),
                    badgeChromeCategoryAnalyticsData(entry.category, "detail-header"),
                  )
                }
              >
                {entry.category}
              </CategoryPill>
              <TrustDrilldown entry={entry} surface="detail-header" />
              <SourceBadge
                status={entry.source}
                asLink
                onNavigate={() =>
                  trackEvent(
                    badgeChromeSourceAnalyticsEvent(),
                    badgeChromeSourceAnalyticsData(entry.source, "detail-header"),
                  )
                }
              />
              <InstallRiskBadge
                hideWhenRedundant
                entry={entry}
                asButton
                onActivate={(risk) =>
                  trackEvent(
                    badgeChromeInstallRiskAnalyticsEvent(),
                    badgeChromeInstallRiskAnalyticsData(risk, "detail-header"),
                  )
                }
              />
              <NotesPresenceChips
                entry={entry}
                className="ml-1"
                interactive
                onNoteClick={(noteKind, present) =>
                  trackEvent(
                    badgeChromeNotesAnalyticsEvent(),
                    badgeChromeNotesAnalyticsData(noteKind, present, "detail-header"),
                  )
                }
              />
            </div>
            <WatchButton
              id={`entry:${entry.category}/${entry.slug}`}
              kind="entry"
              label={entry.title}
              href={`/entry/${entry.category}/${entry.slug}`}
              size="sm"
              analyticsEntry={{ category: entry.category, slug: entry.slug }}
            />
            <ShareMenu
              url={entryUrl}
              title={entry.title}
              description={entry.description}
              ogUrl={`/og/${entry.category}/${entry.slug}`}
              llmsUrl={`/${entry.category}/${entry.slug}/llms.txt`}
              analyticsEntry={{ category: entry.category, slug: entry.slug }}
            />
          </div>

          <div
            className={cn(
              "flex min-w-0 items-start gap-4 sm:mt-4",
              sponsor && "-mx-3 rounded-xl bg-accent/5 px-3 py-2",
            )}
          >
            <EntryBrandMark entry={entry} size="lg" priority className="mt-1" />
            <div className="min-w-0 flex-1">
              {sponsor ? <EntrySponsorLabel /> : null}
              <h1 className="h-display-1 h-display-compact text-ink text-balance">{entry.title}</h1>
            </div>
          </div>
          {/* Phones: one plain line in place of the badge row and the meta row. */}
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted sm:hidden">
            <LinkedEntryAuthor entry={entry} links={attribution} showSubmitter={false} />
            {entry.repoStats?.stars !== undefined && (
              <>
                <span aria-hidden>·</span>
                <span
                  className="inline-flex items-center gap-1 font-mono text-[11px]"
                  title="Source repository stars"
                >
                  <Star className="h-3 w-3" aria-hidden />
                  {formatCompact(entry.repoStats.stars)}
                </span>
              </>
            )}
            {headerSummary.map((part) => (
              <Fragment key={part}>
                <span aria-hidden>·</span>
                <span>{part}</span>
              </Fragment>
            ))}
            {headerFlag ? <ListingFlag flag={headerFlag} /> : null}
          </div>
          <p className="mt-4 max-w-2xl text-pretty text-base text-ink-muted sm:text-lg">
            {entry.description}
          </p>
          {sponsor ? <EntrySponsorNotice sponsor={sponsor} /> : null}
          <div className="mt-4 hidden flex-wrap items-center gap-3 text-xs text-ink-muted sm:flex">
            <LinkedEntryAuthor entry={entry} links={attribution} />
            <span>·</span>
            <span>added {entry.dateAdded}</span>
            <span>·</span>
            <span>updated {updated}</span>
            {entry.repoStats?.stars !== undefined && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1" title="Source repository stars">
                  <Star className="h-3 w-3" />
                  {entry.repoStats.stars.toLocaleString()} source repo stars
                </span>
              </>
            )}
            {entry.repoStats?.archived && (
              <>
                <span>·</span>
                <a href="#archived" className="text-ink underline underline-offset-4">
                  source repo archived
                </a>
              </>
            )}
            {entry.serverCheck && (
              <>
                <span>·</span>
                <ServerCheckLabel check={entry.serverCheck} />
              </>
            )}
            {licenses && (
              <>
                <span>·</span>
                <span>{licenses}</span>
              </>
            )}
            <span>·</span>
            <div className="flex flex-wrap gap-1">
              {entry.platforms.map((p) => (
                <PlatformChip key={p} id={p} asLink surface="detail-header" />
              ))}
            </div>
          </div>
          {/* Harness and Platform share ids; show only harnesses the platform chips above omit. */}
          {extraHarnesses.length > 0 && (
            <div className="mt-3 hidden flex-wrap items-center gap-1.5 sm:flex">
              <span className="eyebrow mr-1">Harness</span>
              {extraHarnesses.map((h) => (
                <HarnessBadge key={h} id={h} asLink surface="detail-header" />
              ))}
            </div>
          )}
          <EntryFacets entry={entry} density="card" className="mt-3" />
          {(entry.prerequisites?.length || entry.disclosure) && (
            <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-ink-muted">
              {entry.prerequisites?.length ? (
                <a
                  href="#prerequisites"
                  className="font-medium text-ink underline underline-offset-4"
                >
                  Setup requirements ({entry.prerequisites.length})
                </a>
              ) : null}
              {entry.disclosure && <span className="break-words">{entry.disclosure}</span>}
            </div>
          )}
          <div className="max-lg:order-5">
            <AgentReference key={entry.category + "/" + entry.slug} entry={entry} />
          </div>
          <div id="dossier-header-sentinel" aria-hidden className="h-px w-full max-lg:order-1" />
        </header>

        <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:min-w-0">
          <EntryDetailCommandCenter
            entry={entry}
            risk={risk}
            harnessAvailable={harnessAvailable}
            harness={harness as Harness | null}
            onHarnessChange={(h) => setHarness(h)}
            liveVariants={liveVariants}
            tab={tab}
            onTabChange={onTabChange}
            tabPayload={tabPayload}
            relatedCount={relatedRefs.length}
            guideCount={guideRefs.length}
            compareCta={{
              inCompare,
              compareCount: compare.items.length,
              compareIds,
              onToggle: onToggleCompare,
              onOpenCompare,
              onOpenFullCompare,
            }}
          />
          <EntryInstallCli entry={entry} className="max-lg:order-7" />
          <EntryPluginInstall entry={entry} className="max-lg:order-7" />
        </div>

        {/* Body */}
        <div className="min-w-0 space-y-8 py-8 max-lg:order-3 lg:col-start-1 lg:row-span-2 lg:row-start-2">
          {/* A "review" verdict is the command center's banner; the body repeats only "high". */}
          {risk === "high" && (
            <section
              id="risk-callout"
              className={cn(
                "scroll-mt-24 flex items-start gap-3 rounded-xl border p-4 text-sm",
                risk === "high"
                  ? "border-trust-blocked/40 bg-trust-blocked/5"
                  : "border-trust-review/40 bg-trust-review/5",
              )}
            >
              {risk === "high" ? (
                <OctagonX className="mt-0.5 h-4 w-4 shrink-0 text-trust-blocked" aria-hidden />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-trust-review" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-ink">
                  {INSTALL_RISK_LABEL[risk]} —{" "}
                  {risk === "high" ? "do not install without review" : "review before installing"}
                </div>
                <p className="mt-1 text-ink-muted">{INSTALL_RISK_DETAIL[risk]}</p>
              </div>
            </section>
          )}
          {entry.repoStats?.archived && <ArchivedNotice url={entry.repoStats.url} />}
          <DossierSection id="about" title="About this resource">
            {entry.bodyHtml ? (
              <MarkdownHtml html={entry.bodyHtml} />
            ) : entry.body ? (
              <pre className="whitespace-pre-wrap rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs">
                {entry.body}
              </pre>
            ) : (
              <div className="space-y-3">
                <p>
                  <strong>{entry.title}</strong> is a{" "}
                  {categoryLabels[entry.category] ?? entry.category} resource for Claude
                  {entry.author ? ` by ${entry.author}` : ""}, curated and metadata-reviewed in the
                  HeyClaude registry.{" "}
                  {categoryUsageHints[entry.category] ??
                    "Open the source to review it before installing."}
                </p>
                {entry.platforms.length > 0 && (
                  <p>
                    Compatible with <span className="text-ink">{entry.platforms.join(", ")}</span>.
                  </p>
                )}
                {entry.tags.length > 0 && <p>Covers {entry.tags.slice(0, 8).join(", ")}.</p>}
                <p className="text-ink-muted">
                  Trust and source signals come from metadata review, not runtime scanning — always
                  read the source before installing anything that touches your filesystem, network,
                  or credentials.
                </p>
              </div>
            )}
            {entry.headings && entry.headings.length > 0 && (
              <div className="mt-5 rounded-lg border border-border bg-surface-2 p-3">
                <div className="eyebrow mb-2">Content outline</div>
                <ul className="grid gap-1 text-xs text-ink-muted sm:grid-cols-2">
                  {entry.headings.slice(0, 16).map((heading) => (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        className="hover:text-ink"
                        onClick={() =>
                          trackEvent(
                            dossierTocSectionAnalyticsEvent(),
                            dossierTocSectionAnalyticsData(
                              entry.category,
                              entry.slug,
                              heading.id,
                              DOSSIER_TOC_CONTENT_OUTLINE_SURFACE,
                            ),
                          )
                        }
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {entry.tags.map((t, rowIndex) => {
                const slug = tagSlug(t);
                const base =
                  "inline-flex rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-ink-muted";
                // Tags that slugify to empty (all-symbol) have no hub — render a static chip.
                if (!slug) {
                  return (
                    <span key={t} className={base}>
                      #{t}
                    </span>
                  );
                }
                const destination = entryDetailTagSelectDestination(slug);
                if (!destination) {
                  return (
                    <span key={t} className={base}>
                      #{t}
                    </span>
                  );
                }
                return (
                  <Link
                    key={t}
                    to={destination.to}
                    params={destination.params}
                    onClick={() =>
                      trackEvent(
                        entryDetailTagAnalyticsEvent(),
                        entryDetailTagAnalyticsData(
                          entry.category,
                          entry.slug,
                          slug,
                          rowIndex,
                          entry.tags.length,
                        ),
                      )
                    }
                    className={`${base} hover:border-border-strong hover:text-ink`}
                  >
                    #{t}
                  </Link>
                );
              })}
            </div>
          </DossierSection>

          {entry.serverCheck?.tools && (
            <DossierSection id="tools" icon={Wrench} title="Tools">
              <ServerTools check={entry.serverCheck} tools={entry.serverCheck.tools} />
            </DossierSection>
          )}
          <EntrySetupSnapshotPanel entry={entry} />
          {entry.safetyNotes && (
            <DossierSection id="safety" icon={ShieldCheck} title="Safety notes" tone="trust">
              <NoteList value={entry.safetyNotesList ?? [entry.safetyNotes]} />
            </DossierSection>
          )}
          {entry.privacyNotes && (
            <DossierSection id="privacy" icon={AlertTriangle} title="Privacy notes">
              <NoteList value={entry.privacyNotesList ?? [entry.privacyNotes]} />
            </DossierSection>
          )}
          {entry.prerequisites && entry.prerequisites.length > 0 && (
            <DossierSection id="prerequisites" icon={ListChecks} title="Prerequisites">
              <ul className="space-y-1.5">
                {entry.prerequisites.map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <ListChecks
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted"
                      aria-hidden
                    />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </DossierSection>
          )}
          {hasSchema && <SchemaDetails entry={entry} />}
          {faqs.length > 0 && (
            <DossierSection id="faq" title="Frequently asked">
              <dl className="space-y-4">
                {faqs.map((item) => (
                  <div key={item.q}>
                    <dt className="font-semibold text-ink">{item.q}</dt>
                    <dd className="mt-1">
                      {item.command ? (
                        <>
                          {item.a.slice(0, item.a.length - item.command.length)}
                          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-xs text-ink">
                            {item.command}
                          </code>
                        </>
                      ) : (
                        item.a
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </DossierSection>
          )}
          <DossierSection id="citation-facts" icon={FileText} title="Citation facts">
            <p className="mb-4 max-w-2xl text-sm text-ink-muted">
              Source-backed facts for citing this resource, derived directly from the registry —
              also available as{" "}
              <a
                href={`/${entry.category}/${entry.slug}/llms.txt`}
                onClick={() =>
                  trackEvent(
                    entryDetailCitationPlainTextAnalyticsEvent(),
                    entryDetailCitationPlainTextAnalyticsData(entry.category, entry.slug),
                  )
                }
                className="text-ink underline-offset-2 hover:underline"
              >
                plain text
              </a>{" "}
              for AI assistants.
            </p>
            <CitationFacts entry={entry} />
          </DossierSection>
          <DossierSection id="citations" icon={FileText} title="Source citations">
            <SourceCitations entry={entry} submitterSlug={attribution.submitter} />
          </DossierSection>

          <BadgeSection category={entry.category} slug={entry.slug} title={entry.title} />

          {showDossierCompareSection && (
            <DossierSection id="compare" title="How it compares">
              <p className="mb-4 text-sm text-ink-muted">
                {entry.title} side by side with{" "}
                {alternatives.length === 1
                  ? "its closest alternative"
                  : `${alternatives.length} alternatives`}{" "}
                on trust, install, platform support, and disclosed safety notes — all from reviewed
                registry metadata.
              </p>
              {dossierCompareUi.bannerTexts.length > 0 ? (
                <div className="mb-4 space-y-1.5">
                  {dossierCompareUi.bannerTexts.map((text) => (
                    <p key={text} className="text-sm text-ink-muted">
                      {text}
                    </p>
                  ))}
                </div>
              ) : null}
              <ComparisonTable entries={[entry, ...alternatives]} showNextActions />
              {dossierCompareUi.interactiveSearch
                ? (() => {
                    const destination = entryDetailCompareEgressDestination(
                      "dossier-interactive",
                      dossierCompareUi.interactiveSearch.ids,
                    );
                    if (!destination || !("search" in destination)) return null;
                    return (
                      <Link
                        to={destination.to}
                        search={destination.search}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
                        onClick={() =>
                          trackCompareEgress(
                            ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_COMPARE,
                            "dossier-interactive",
                            alternatives.length + 1,
                            true,
                          )
                        }
                      >
                        <ArrowLeft className="h-4 w-4" />
                        {dossierCompareUi.interactiveLinkLabel}
                      </Link>
                    );
                  })()
                : null}
            </DossierSection>
          )}

          {(relGroups.length > 0 || relatedRefs.length > 0) && (
            <DossierSection id="related" title="Related resources">
              {relGroups.length > 0 ? (
                <div className="flex flex-col gap-6">
                  {relGroups.map((g) => (
                    <div key={g.relation}>
                      <div className="eyebrow mb-2">{RELATION_LABELS[g.relation] ?? "Related"}</div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {g.refs.map((ref) => (
                          <ResourceCard
                            key={ref}
                            {...cards[ref]}
                            variant="grid"
                            analyticsSurface="detail-related"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {relatedRefs.map((ref) => (
                    <ResourceCard
                      key={ref}
                      {...cards[ref]}
                      variant="grid"
                      analyticsSurface="detail-related"
                    />
                  ))}
                </div>
              )}
              <div className="mt-3 text-right">
                {(() => {
                  const destination = entryDetailCategoryHubDestination(entry.category);
                  if (!destination) return null;
                  return (
                    <Link
                      to={destination.to}
                      params={destination.params}
                      onClick={() =>
                        trackEvent(
                          entryDetailCategoryHubAnalyticsEvent(),
                          entryDetailCategoryHubAnalyticsData(entry.category, entry.slug),
                        )
                      }
                      className="story-link text-xs font-medium text-ink"
                    >
                      More in {categoryLabels[entry.category] ?? entry.category} →
                    </Link>
                  );
                })()}
              </div>
            </DossierSection>
          )}

          {guideRefs.length > 0 && (
            <DossierSection id="guides" title="Related guides">
              <p className="mb-3 text-sm text-ink-muted">
                Source-backed guides for putting this to work.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {guideRefs.map((ref) => (
                  <ResourceCard
                    key={ref}
                    {...cards[ref]}
                    variant="grid"
                    analyticsSurface="detail-guides"
                  />
                ))}
              </div>
            </DossierSection>
          )}

          {hasFeaturedLinks && (
            <DossierSection id="featured-in" title="Featured in">
              <ul className="flex flex-col gap-2 text-sm">
                {featuredIn.map((l) => {
                  const bestListLink = featuredUi.bestListLinks.find(
                    (link) => link.slug === l.slug,
                  );
                  const listDestination = entryDetailCompareEgressDestination("best-list", l.slug);
                  const interactiveDestination =
                    bestListLink?.search &&
                    entryDetailCompareEgressDestination(
                      "best-list-interactive",
                      bestListLink.search.ids,
                    );
                  if (!listDestination || !("params" in listDestination)) return null;
                  return (
                    <li
                      key={`best-${l.slug}`}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-1"
                    >
                      <Link
                        to={listDestination.to}
                        params={listDestination.params}
                        className="story-link text-ink"
                        onClick={() =>
                          trackCompareEgress(
                            ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_FEATURED,
                            "best-list",
                            l.entryCount,
                            Boolean(bestListLink?.search),
                          )
                        }
                      >
                        Best list: {l.title}
                      </Link>
                      {interactiveDestination && "search" in interactiveDestination ? (
                        <Link
                          to={interactiveDestination.to}
                          search={interactiveDestination.search}
                          className="text-xs text-ink-muted hover:text-ink"
                          onClick={() =>
                            trackCompareEgress(
                              ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_FEATURED,
                              "best-list-interactive",
                              l.entryCount,
                              true,
                            )
                          }
                        >
                          {bestListLink?.label}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
                {comparedIn.map((c) => {
                  const featuredLink = featuredUi.comparisonLinks.find(
                    (link) => link.slug === c.slug,
                  );
                  const pageDestination = entryDetailCompareEgressDestination(
                    "comparison-page",
                    c.slug,
                  );
                  const interactiveDestination =
                    featuredLink?.search &&
                    entryDetailCompareEgressDestination(
                      "comparison-interactive",
                      featuredLink.search.ids,
                    );
                  if (!pageDestination || !("params" in pageDestination)) return null;
                  return (
                    <li
                      key={`cmp-${c.slug}`}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-1"
                    >
                      <Link
                        to={pageDestination.to}
                        params={pageDestination.params}
                        className="story-link text-ink"
                        onClick={() =>
                          trackCompareEgress(
                            ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_FEATURED,
                            "comparison-page",
                            c.entryCount,
                            Boolean(featuredLink?.search),
                          )
                        }
                      >
                        Comparison: {c.title}
                      </Link>
                      {interactiveDestination && "search" in interactiveDestination ? (
                        <Link
                          to={interactiveDestination.to}
                          search={interactiveDestination.search}
                          className="text-xs text-ink-muted hover:text-ink"
                          onClick={() =>
                            trackCompareEgress(
                              ENTRY_DETAIL_COMPARE_EGRESS_SURFACE_FEATURED,
                              "comparison-interactive",
                              c.entryCount,
                              true,
                            )
                          }
                        >
                          {featuredLink?.label}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </DossierSection>
          )}

          {/* Decision aids for teams planning a rollout. Collapsed so a visitor
              reads what the resource is, how to install it and its safety notes
              first. */}
          <details
            id="analysis"
            className="group scroll-mt-24 rounded-xl border border-border bg-surface"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
              <span>Adoption analysis: playbook, evidence, timeline and benchmarks</span>
              <span className="text-xs font-normal text-ink-subtle group-open:hidden">Show</span>
              <span className="hidden text-xs font-normal text-ink-subtle group-open:inline">
                Hide
              </span>
            </summary>
            <div className="min-w-0 space-y-8 px-3 pb-4">
              <EntryDetailDecisionPlaybook
                state={decisionPlaybook}
                compareIds={compareIds}
                onToggleCompare={onPlaybookToggleCompare}
                onOpenCompareTray={onPlaybookOpenCompareTray}
                onAction={onPlaybookAction}
              />
              <EntryAdoptionPlanPanel
                state={adoptionPlan}
                selectedPreset={adoptionPreset}
                onSelectPreset={onAdoptionPresetSelect}
              />
              <EntryEvidenceReadinessMatrix
                state={evidenceMatrix}
                category={entry.category}
                slug={entry.slug}
                selectedPreset={evidencePreset}
                onSelectPreset={onEvidencePresetSelect}
              />
              <EntryDecisionTimelinePanel
                state={decisionTimeline}
                category={entry.category}
                slug={entry.slug}
                selectedPreset={timelinePreset}
                onSelectPreset={onTimelinePresetSelect}
              />
              <EntryCompareBenchmarkPanel
                state={compareBenchmark}
                category={entry.category}
                slug={entry.slug}
                selectedPreset={benchmarkPreset}
                onSelectPreset={onBenchmarkPresetSelect}
              />
              <EntryPrerequisiteReadinessPanel
                state={prerequisiteReadiness}
                category={entry.category}
                slug={entry.slug}
              />
              <EntrySafetySurfacePanel
                state={safetySurface}
                category={entry.category}
                slug={entry.slug}
              />
            </div>
          </details>
          <DossierSection id="signals" title="Signals">
            <EntrySignalsPanel category={entry.category} slug={entry.slug} />
            <EntryActivityPanel category={entry.category} slug={entry.slug} />
          </DossierSection>

          <McpConnectLink lead="Find, compare and install entries like this one from your AI client." />

          <NewsletterInline
            variant="quiet"
            title="More like this, weekly"
            description="A short, calm digest of reviewed Claude resources. Unsubscribe any time."
            source={`entry:${entry.category}/${entry.slug}`}
          />
        </div>

        <EntryDetailRail
          className="space-y-6 pb-8 max-lg:order-8 max-lg:mt-6 lg:col-start-2 lg:row-start-3 lg:pt-6"
          entry={entry}
          authorSlug={attribution.author}
          submitterSlug={provenanceSubmitter}
          tocItems={tocItems}
        />
      </div>
      <EntryDetailMobileActionBar
        entry={entry}
        copyPayload={tabPayload}
        copyVariant={tab}
        compareCta={{
          inCompare,
          compareCount: compare.items.length,
          onToggle: onMobileToggleCompare,
        }}
      />
      <div className="h-14 lg:hidden" aria-hidden />
    </div>
  );
}

function BadgeSection({
  category,
  slug,
  title,
}: {
  category: string;
  slug: string;
  title: string;
}) {
  const badgeUrl = absoluteUrl(`/badge/${category}/${slug}.svg`);
  const entryUrl = absoluteUrl(`/entry/${category}/${slug}`);
  const markdown = `[![Listed on HeyClaude](${badgeUrl})](${entryUrl})`;
  return (
    <DossierSection id="badge" icon={BadgeCheck} title="Add this badge to your README">
      <p className="text-ink-muted">
        Show that <span className="text-ink">{title}</span> is listed on HeyClaude. Paste this
        Markdown into your README — it renders the badge and links back to this page.
      </p>
      <div className="mt-3 flex items-center gap-3">
        <a
          href={entryUrl}
          target="_blank"
          rel="noreferrer"
          onClick={() =>
            trackEvent(
              entryDetailBadgePreviewAnalyticsEvent(),
              entryDetailBadgePreviewAnalyticsData(category, slug),
            )
          }
        >
          <img src={badgeUrl} alt="Listed on HeyClaude" height={20} className="h-5 w-auto" />
        </a>
      </div>
      <div className="mt-3 flex items-start gap-2">
        <pre className="min-w-0 flex-1 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-[12px] leading-relaxed text-ink">
          <code>{markdown}</code>
        </pre>
        <CopyButton
          value={markdown}
          label="Copy"
          iconOnly
          size="md"
          toastLabel="Badge Markdown copied"
          event={entryDetailBadgeCopyAnalyticsEvent()}
          eventData={entryDetailBadgeCopyAnalyticsData(category, slug)}
        />
      </div>
    </DossierSection>
  );
}

function SchemaDetails({ entry }: { entry: Entry }) {
  return (
    <DossierSection id="schema" icon={BadgeCheck} title="Schema details">
      <div className="space-y-5">
        <FieldGrid>
          <FieldRow label="Install type" value={entry.installType} />
          <FieldRow
            label="Reading time"
            value={entry.readingTime ? `${entry.readingTime} min` : undefined}
          />
          <FieldRow label="Difficulty score" value={entry.difficultyScore?.toString()} />
          <FieldRow label="Troubleshooting" value={booleanLabel(entry.hasTroubleshooting)} />
          <FieldRow label="Breaking changes" value={booleanLabel(entry.hasBreakingChanges)} />
        </FieldGrid>

        {entry.repoStats && (
          <MetadataGroup title="Source repository stats" icon={Star}>
            <FieldGrid>
              <FieldRow label="Scope" value={entry.repoStats.label ?? "Source repo"} />
              <FieldRow
                label="Stars"
                value={
                  entry.repoStats.stars !== undefined
                    ? `${entry.repoStats.stars.toLocaleString()} source repo stars`
                    : undefined
                }
              />
              <FieldRow
                label="Forks"
                value={
                  entry.repoStats.forks !== undefined
                    ? entry.repoStats.forks.toLocaleString()
                    : undefined
                }
              />
              <FieldRow label="Last push" value={entry.repoStats.updatedAt?.slice(0, 10)} />
              <FieldRow
                label="Status"
                value={entry.repoStats.archived ? "Archived by its owner" : undefined}
              />
              <FieldRow
                label="License"
                value={folderLicense(entry.repoUrl)?.license ?? repoLicenseLabel(entry.repoStats)}
              />
            </FieldGrid>
          </MetadataGroup>
        )}

        {(entry.downloadUrl || entry.packageVerified !== undefined || entry.downloadSha256) && (
          <MetadataGroup title="Package metadata" icon={Package}>
            <FieldGrid>
              <FieldRow
                label="Download URL"
                value={entry.downloadUrl}
                href={entry.downloadUrl}
                onLinkClick={() =>
                  trackEvent(
                    entryDetailSchemaLinkAnalyticsEvent(),
                    entryDetailSchemaLinkAnalyticsData(
                      entry.category,
                      entry.slug,
                      "download",
                      outboundHost(entry.downloadUrl!),
                    ),
                  )
                }
              />
              <FieldRow label="Package verified" value={booleanLabel(entry.packageVerified)} />
              <FieldRow label="SHA-256" value={entry.downloadSha256} mono />
            </FieldGrid>
          </MetadataGroup>
        )}

        {(entry.skillType ||
          entry.skillLevel ||
          entry.verificationStatus ||
          entry.verifiedAt ||
          entry.retrievalSources?.length ||
          entry.testedPlatforms?.length ||
          entry.platformCompatibility?.length) && (
          <MetadataGroup title="Skill and platform metadata" icon={Package}>
            <FieldGrid>
              <FieldRow label="Skill type" value={entry.skillType} />
              <FieldRow label="Skill level" value={entry.skillLevel} />
              <FieldRow label="Verification" value={entry.verificationStatus} />
              <FieldRow label="Verified at" value={entry.verifiedAt} />
            </FieldGrid>
            <PillList label="Retrieval sources" values={entry.retrievalSources} />
            <PillList label="Made for" values={entry.testedPlatforms} />
            {entry.platformCompatibility?.length ? (
              <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-2 text-ink-subtle">
                    <tr>
                      <th className="px-3 py-2 font-medium">Platform</th>
                      <th className="px-3 py-2 font-medium">Support</th>
                      <th className="px-3 py-2 font-medium">Install path</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {entry.platformCompatibility.map((item) => (
                      <tr key={`${item.platform}-${item.installPath ?? ""}`}>
                        <td className="px-3 py-2 text-ink">{item.platform}</td>
                        <td className="px-3 py-2 text-ink-muted">
                          {PLATFORM_SUPPORT_LABEL[item.support]}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">
                          {item.installPath ?? item.adapterPath ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </MetadataGroup>
        )}

        {(entry.trigger ||
          entry.commandSyntax ||
          entry.argumentHint ||
          entry.allowedTools?.length ||
          entry.scriptLanguage ||
          entry.scriptBody) && (
          <MetadataGroup title="Runtime and command metadata" icon={Terminal}>
            <FieldGrid>
              <FieldRow label="Trigger" value={entry.trigger} />
              <FieldRow label="Command syntax" value={entry.commandSyntax} mono />
              <FieldRow label="Argument hint" value={entry.argumentHint} />
              <FieldRow label="Script language" value={entry.scriptLanguage} />
            </FieldGrid>
            <PillList label="Allowed tools" values={entry.allowedTools} />
            <CodeDisclosure
              label="Script body"
              value={entry.scriptBody}
              category={entry.category}
              slug={entry.slug}
              kind="script-body"
            />
          </MetadataGroup>
        )}

        {(entry.items?.length ||
          entry.installationOrder?.length ||
          entry.estimatedSetupTime ||
          entry.difficulty) && (
          <MetadataGroup title="Collection metadata" icon={Layers}>
            <FieldGrid>
              <FieldRow
                label="Items"
                value={entry.items?.length ? `${entry.items.length} entries` : undefined}
              />
              <FieldRow label="Estimated setup" value={entry.estimatedSetupTime} />
              <FieldRow label="Difficulty" value={entry.difficulty} />
            </FieldGrid>
            <CollectionItemList
              values={entry.items}
              fromCategory={entry.category}
              fromSlug={entry.slug}
            />
            <PillList label="Installation order" values={entry.installationOrder} />
          </MetadataGroup>
        )}

        {(entry.websiteUrl ||
          entry.pricingModel ||
          entry.disclosure ||
          entry.applicationCategory ||
          entry.operatingSystem) && (
          <MetadataGroup title="Tool listing metadata" icon={Globe2}>
            <FieldGrid>
              <FieldRow
                label="Website"
                value={entry.websiteUrl}
                href={entry.websiteUrl}
                onLinkClick={() =>
                  trackEvent(
                    entryDetailSchemaLinkAnalyticsEvent(),
                    entryDetailSchemaLinkAnalyticsData(
                      entry.category,
                      entry.slug,
                      "website",
                      outboundHost(entry.websiteUrl!),
                    ),
                  )
                }
              />
              <FieldRow label="Pricing" value={entry.pricingModel} />
              <FieldRow label="Disclosure" value={entry.disclosure} />
              <FieldRow label="Application category" value={entry.applicationCategory} />
              <FieldRow label="Operating system" value={entry.operatingSystem} />
            </FieldGrid>
          </MetadataGroup>
        )}

        <CodeDisclosure
          label={fullCopyLabel(entry)}
          value={entry.fullCopy ?? entry.copySnippet}
          category={entry.category}
          slug={entry.slug}
          kind="full-copy"
        />
      </div>
    </DossierSection>
  );
}

function MetadataGroup({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-ink">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {title}
      </div>
      {children}
    </div>
  );
}

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-3 sm:grid-cols-2">{children}</dl>;
}

function FieldRow({
  label,
  value,
  href,
  mono,
  onLinkClick,
}: {
  label: string;
  value?: string;
  href?: string;
  mono?: boolean;
  onLinkClick?: () => void;
}) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-ink-subtle">{label}</dt>
      <dd className={cn("mt-0.5 break-words text-sm text-ink", mono && "font-mono text-xs")}>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer ugc nofollow"
            className="hover:underline"
            onClick={onLinkClick}
          >
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function PillList({ label, values }: { label: string; values?: string[] }) {
  if (!values?.length) return null;
  return (
    <div className="mt-3">
      <div className="mb-1.5 text-[10px] uppercase tracking-wider text-ink-subtle">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((value) => (
          <span
            key={value}
            className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-ink-muted"
          >
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}

function CollectionItemList({
  values,
  fromCategory,
  fromSlug,
}: {
  values?: string[];
  fromCategory: string;
  fromSlug: string;
}) {
  if (!values?.length) return null;
  return (
    <div className="mt-3">
      <div className="mb-1.5 text-[10px] uppercase tracking-wider text-ink-subtle">
        Included entries
      </div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((value, itemIndex) => {
          const [category, slug] = value.split("/");
          if (category && slug) {
            const destination = entryDetailCollectionEntryDestination(category, slug);
            if (!destination) {
              return (
                <span
                  key={value}
                  className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted"
                >
                  {value}
                </span>
              );
            }
            return (
              <Link
                key={value}
                to={destination.to}
                params={destination.params}
                onClick={() =>
                  trackEvent(
                    entryDetailCollectionEntryAnalyticsEvent(),
                    entryDetailCollectionEntryAnalyticsData(
                      fromCategory,
                      fromSlug,
                      value,
                      itemIndex,
                      values.length,
                    ),
                  )
                }
                className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted hover:text-ink"
              >
                {value}
              </Link>
            );
          }
          return (
            <span
              key={value}
              className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted"
            >
              {value}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// Agents and custom commands copy as a file; say where the harness reads it.
function fullCopyLabel(entry: Entry) {
  const isFile = entry.fullCopy?.startsWith("---\n");
  if (isFile && entry.category === "agents")
    return `Subagent file: save as .claude/agents/${entry.slug}.md`;
  if (isFile && entry.category === "commands")
    return `Command file: save as ${commandFilePath(entry)}`;
  if (entry.category === "rules" && entry.fullCopy)
    return `Rule: save as .claude/rules/${entry.slug}.md, or paste into CLAUDE.md or AGENTS.md`;
  return "Full copyable content";
}

function CodeDisclosure({
  label,
  value,
  category,
  slug,
  kind,
}: {
  label: string;
  value?: string;
  category: string;
  slug: string;
  kind: EntryDetailCodeDisclosureKind;
}) {
  if (!value) return null;
  return (
    <details
      className="mt-3 rounded-lg border border-border bg-background"
      onToggle={(e) => {
        const open = (e.currentTarget as HTMLDetailsElement).open;
        trackEvent(
          entryDetailCodeDisclosureAnalyticsEvent(),
          entryDetailCodeDisclosureAnalyticsData(category, slug, kind, open),
        );
      }}
    >
      <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-ink">{label}</summary>
      <pre className="max-h-96 overflow-auto border-t border-border p-3 font-mono text-[12px] leading-relaxed text-ink">
        <code>{value}</code>
      </pre>
    </details>
  );
}

function NoteList({ value }: { value: string[] }) {
  return (
    <ul className="space-y-1.5">
      {value.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function MarkdownHtml({ html }: { html: string }) {
  // Long install commands scroll inside their block instead of spilling out of the card.
  return (
    <div
      className="min-w-0 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border [&_pre]:bg-surface-2 [&_pre]:p-3 [&_pre]:text-xs"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function DossierSection({
  id,
  title,
  icon: Icon,
  tone,
  children,
}: {
  id?: string;
  title: string;
  icon?: React.ElementType;
  tone?: "trust";
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        "surface-raised scroll-mt-24 rounded-xl border bg-surface p-5",
        tone === "trust" ? "border-trust-trusted/40" : "border-border",
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-ink" />}
        <h2 className="font-display text-base font-semibold tracking-tight text-ink">{title}</h2>
      </div>
      <div className="prose-editorial text-sm">{children}</div>
    </section>
  );
}
