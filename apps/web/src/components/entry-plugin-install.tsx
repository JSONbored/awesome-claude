import * as React from "react";

import { ClientToggle } from "@/components/client-toggle";
import { CommandBlock } from "@/components/command-block";
import {
  entryDetailCopyAnalyticsData,
  entryDetailCopyAnalyticsEvent,
} from "@/lib/entry-detail-cta-events";
import { pluginInstalls } from "@/lib/entry-plugin-lib";
import { recordIntentEvent } from "@/lib/intent-event-client";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/** How to install one of our own entries as a plugin. Renders nothing for any other entry. */
export function EntryPluginInstall({ entry, className }: { entry: Entry; className?: string }) {
  const installs = pluginInstalls(entry);
  const [client, setClient] = React.useState("");
  const active = installs.find((item) => item.id === client) ?? installs[0];
  if (!active) return null;

  return (
    <section
      aria-labelledby="entry-plugin-install"
      className={cn("mt-4 rounded-lg border border-border bg-surface p-4", className)}
    >
      <h2 id="entry-plugin-install" className="text-sm font-medium text-ink">
        Install as a plugin
      </h2>
      <ClientToggle clients={installs} activeId={active.id} onSelect={setClient} />
      <CommandBlock
        command={active.command}
        className="mt-3"
        event={entryDetailCopyAnalyticsEvent("install")}
        eventData={entryDetailCopyAnalyticsData(entry.category, entry.slug, `plugin_${active.id}`)}
        onCopied={() => void recordIntentEvent("install", entry)}
      />
      <p className="mt-2 text-xs leading-5 text-ink-muted">
        {active.note} If the plugin is not found, run{" "}
        <code className="font-mono text-ink [overflow-wrap:anywhere]">{active.refresh}</code> first.
      </p>
    </section>
  );
}
