import * as React from "react";

import { CopyButton } from "@/components/copy-button";
import { entryInstallCli } from "@/lib/entry-install-cli-lib";
import { cn } from "@/lib/utils";
import type { Entry } from "@/types/registry";

/**
 * One command that writes this entry's files for the chosen coding agent.
 * Renders nothing for entries the install command cannot write.
 */
export function EntryInstallCli({ entry }: { entry: Entry }) {
  const cli = React.useMemo(
    () => entryInstallCli(entry as unknown as Parameters<typeof entryInstallCli>[0]),
    [entry],
  );
  const [client, setClient] = React.useState<string>("");
  if (!cli) return null;
  const active = cli.clients.find((item) => item.id === client) ?? cli.clients[0];
  const command = cli.commands[active.id];

  return (
    <section
      aria-labelledby="entry-install-cli"
      className="mt-4 rounded-lg border border-border bg-surface p-4"
    >
      <h2 id="entry-install-cli" className="text-sm font-medium text-ink">
        Install from the terminal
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
      <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-background p-2.5 text-xs text-ink">
        <code>{command}</code>
      </pre>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <CopyButton value={command} label="Copy command" />
        <a
          href={cli.stackHref}
          className="text-ink-muted underline-offset-2 hover:text-ink hover:underline"
        >
          Start a stack with this entry
        </a>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Prints every file it would write for {active.label} and changes nothing. Read the plan, then
        run it again with <code>--write</code>.
      </p>
    </section>
  );
}
