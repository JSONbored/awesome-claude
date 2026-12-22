import { ArrowUpRight } from "lucide-react";
import { setupLink } from "@heyclaude/registry/presentation";
import { trackEvent } from "@/lib/analytics";
import {
  harnessSetupLinkAnalyticsEvent,
  harnessVariantSelectAnalyticsData,
} from "@/lib/harness-variant-cta-events";
import { recordIntentEvent } from "@/lib/intent-event-client";
import type { Entry, Harness } from "@/types/registry";

/** Where a config goes in an app and what to set first. It belongs next to every copy of it. */
export function SetupNote({
  entry,
  harness,
  surface,
}: {
  entry: Entry;
  harness?: string | null;
  surface: string;
}) {
  const id = (harness ?? "claude-code") as Harness;
  const setup = entry.harnessVariants?.[id];
  if (!setup?.note) return null;
  const link =
    entry.category === "mcp" && setup.configSnippet
      ? setupLink(id, setup.configSnippet, entry.title)
      : undefined;
  return (
    <>
      {link && (
        <a
          href={link}
          target={link.startsWith("https:") ? "_blank" : undefined}
          rel="noreferrer"
          onClick={() => {
            trackEvent(
              harnessSetupLinkAnalyticsEvent(),
              harnessVariantSelectAnalyticsData(entry.category, entry.slug, surface, id),
            );
            void recordIntentEvent("install", entry);
          }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-background hover:bg-ink/90"
        >
          Add to {id === "cursor" ? "Cursor" : "Claude"}
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
      )}
      <p className="mt-2 text-xs leading-5 text-ink-muted">{setup.note}</p>
    </>
  );
}
