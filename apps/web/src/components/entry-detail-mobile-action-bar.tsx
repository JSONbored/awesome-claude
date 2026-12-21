import { useCallback } from "react";
import { toast } from "sonner";
import {
  Copy,
  ExternalLink,
  Package,
  FileText,
  Terminal,
  GitCompare,
  Ellipsis,
} from "lucide-react";
import type { CopyVariant } from "@/lib/dossier-prefs";
import type { Entry } from "@/types/registry";
import {
  ENTRY_COMMAND_CENTER_ID,
  resolveDetailMobileActions,
} from "@/lib/entry-detail-command-center";
import { entryDetailMobileCompareAction } from "@/lib/entry-detail-compare-ui";
import { siteConfig } from "@/lib/site";
import { absoluteUrl } from "@/lib/seo";
import { trackEvent } from "@/lib/analytics";
import { claimCtaAnalyticsData, claimCtaAnalyticsEvent } from "@/lib/conversion-cta-events";
import {
  entryDetailMobileActionAnalyticsData,
  entryDetailMobileActionAnalyticsEvent,
  entryDetailMobileCopyIntentType,
  entryDetailMobileLinkIntentType,
} from "@/lib/entry-detail-cta-events";
import { recordIntentEvent } from "@/lib/intent-event-client";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

type EntryDetailMobileActionBarProps = {
  entry: Entry;
  copyPayload?: string;
  copyVariant: CopyVariant;
  compareCta: {
    inCompare: boolean;
    compareCount: number;
    onToggle: () => void;
  };
};

export function EntryDetailMobileActionBar({
  entry,
  copyPayload,
  copyVariant,
  compareCta,
}: EntryDetailMobileActionBarProps) {
  const entryPageUrl = absoluteUrl(`/entry/${entry.category}/${entry.slug}`);
  const actions = resolveDetailMobileActions(
    entry,
    copyPayload,
    entryPageUrl,
    siteConfig.githubUrl,
  );
  const compareAction = entryDetailMobileCompareAction(
    compareCta.inCompare,
    compareCta.compareCount,
  );

  const onCompare = useCallback(() => {
    if (compareAction.disabled) {
      if (compareAction.hint) toast.error(compareAction.hint);
      return;
    }
    compareCta.onToggle();
  }, [compareAction.disabled, compareAction.hint, compareCta]);

  const onAction = useCallback(
    async (actionId: string) => {
      const action = actions.find((item) => item.id === actionId);
      if (!action) return;

      const analyticsData = entryDetailMobileActionAnalyticsData(
        entry.category,
        entry.slug,
        actionId,
      );

      if (action.kind === "scroll" && action.scrollTargetId) {
        trackEvent(entryDetailMobileActionAnalyticsEvent(actionId), analyticsData);
        const target = document.getElementById(action.scrollTargetId ?? ENTRY_COMMAND_CENTER_ID);
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      if (action.kind === "copy" && action.copyValue) {
        try {
          await navigator.clipboard.writeText(action.copyValue);
          trackEvent(entryDetailMobileActionAnalyticsEvent(actionId), {
            ...analyticsData,
            variant: copyVariant,
          });
          void recordIntentEvent(entryDetailMobileCopyIntentType(entry), entry);
          toast.success(
            entry.installCommand === action.copyValue
              ? "Copied install command"
              : "Copied to clipboard",
          );
        } catch {
          toast.error("Copy failed");
        }
        return;
      }

      if (action.kind === "link" && action.href) {
        if (actionId === "claim") {
          trackEvent(
            claimCtaAnalyticsEvent(),
            claimCtaAnalyticsData("detail-mobile", entry.category, entry.slug),
          );
        } else {
          trackEvent(entryDetailMobileActionAnalyticsEvent(actionId), analyticsData);
        }
        const intentType = entryDetailMobileLinkIntentType(actionId);
        if (intentType) void recordIntentEvent(intentType, entry);
        if (action.external) {
          window.open(action.href, "_blank", "noopener,noreferrer");
        } else {
          window.location.assign(action.href);
        }
      }
    },
    [actions, entry, copyVariant],
  );

  const direct = (id: string) => id === "install" || id === "copy";
  return (
    <nav
      aria-label="Entry actions"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-3 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
    >
      <div className="mx-auto flex max-w-md gap-2">
        {actions
          .filter((action) => direct(action.id))
          .map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => onAction(action.id)}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium ${action.primary ? "bg-ink text-background" : "border border-border bg-surface text-ink"}`}
            >
              {action.id === "install" ? (
                <Package className="size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              {action.id === "install" && !entry.installCommand && !entry.configSnippet
                ? "View"
                : action.label}
            </button>
          ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface text-sm font-medium text-ink"
            >
              <Ellipsis className="size-4" /> More
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="end"
            sideOffset={10}
            collisionPadding={12}
            className="w-60 rounded-xl border-border bg-surface p-1.5 text-ink"
          >
            <DropdownMenuItem
              className="min-h-11 gap-2"
              onSelect={onCompare}
              disabled={compareAction.disabled}
            >
              <GitCompare /> {compareAction.label}
              <span className="ml-auto font-mono text-xs">
                {compareAction.compareCount}/{compareAction.maxCount}
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {actions
              .filter((action) => !direct(action.id))
              .map((action) => (
                <DropdownMenuItem
                  className="min-h-11 gap-2"
                  key={action.id}
                  onSelect={() => void onAction(action.id)}
                >
                  {action.id === "llms" ? (
                    <Terminal />
                  ) : action.external ? (
                    <ExternalLink />
                  ) : (
                    <FileText />
                  )}
                  {action.id === "llms"
                    ? "View plain text"
                    : action.id === "claim"
                      ? "Update listing"
                      : action.label}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
