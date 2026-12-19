import * as React from "react";

import { CommandBlock } from "@/components/command-block";
import { collectionInstallCli, entryInstallCli } from "@/lib/entry-install-cli-lib";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/**
 * One command that writes this entry's files for the chosen coding agent.
 * Renders nothing for entries the install command cannot write.
 */
export function EntryInstallCli({ entry, className }: { entry: Entry; className?: string }) {
  const cli = React.useMemo(() => {
    const target = entry as unknown as Parameters<typeof entryInstallCli>[0];
    return entryInstallCli(target) ?? collectionInstallCli(target);
  }, [entry]);
  const [client, setClient] = React.useState<string>("");
  if (!cli) return null;
  const active = cli.clients.find((item) => item.id === client) ?? cli.clients[0];
  const command = cli.commands[active.id];

  return (
    <section
      aria-labelledby="entry-install-cli"
      className={cn("mt-4 rounded-lg border border-border bg-surface p-4", className)}
    >
      <h2 id="entry-install-cli" className="text-sm font-medium text-ink">
        {cli.collection ? "Install this collection" : "Install from the terminal"}
      </h2>
      {cli.clients.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Coding agent">
          {cli.clients.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === active.id}
              onClick={() => setClient(item.id)}
              className={cn(
                "h-7 rounded-md border px-2.5 text-xs transition-colors",
                item.id === active.id
                  ? "border-ink bg-ink text-background"
                  : "border-border bg-background text-ink-muted hover:border-ink/20 hover:text-ink",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
      <CommandBlock command={command} className="mt-3" />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <a
          href={cli.stackHref}
          className="text-ink-muted underline-offset-2 hover:text-ink hover:underline"
        >
          {cli.collection ? "Open as a stack" : "Start a stack with this entry"}
        </a>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Paste it in your project. Files that already differ are left alone.
        {cli.asksFirst[active.id] ? " It shows each script and asks before installing it." : null}
        {cli.collection && cli.collection.installable[active.id] < cli.collection.total
          ? ` Installs ${cli.collection.installable[active.id]} of ${cli.collection.total} entries for ${active.label}; the others have their own steps.`
          : null}
      </p>
    </section>
  );
}
