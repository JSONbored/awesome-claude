import * as React from "react";
import { ChevronDown, FileText } from "lucide-react";
import { agentReference } from "@/lib/agent-reference";
import type { Entry } from "@/types/registry";
import { CopyButton } from "./copy-button";

export function AgentReference({ entry }: { entry: Pick<Entry, "slug" | "category"> }) {
  const { path, prompt } = agentReference(entry.category, entry.slug);
  const [open, setOpen] = React.useState(false);
  const [markdown, setMarkdown] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch(path, { redirect: "manual", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok || !response.headers.get("content-type")?.startsWith("text/plain"))
          throw Error();
        const text = await response.text();
        if (
          !text.startsWith("# ") ||
          !text.includes(`\nURL: https://heyclau.de/entry/${entry.category}/${entry.slug}\n`)
        )
          throw Error();
        if (!controller.signal.aborted) setMarkdown(text);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMarkdown("");
      });
    return () => controller.abort();
  }, [open, path, entry.category, entry.slug]);

  return (
    <details
      className="group mt-5 rounded-xl border border-border bg-surface"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-medium text-ink">
        <FileText className="size-4 text-ink-muted" aria-hidden />
        Use with an AI assistant
        <ChevronDown className="ml-auto size-4 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-border p-4 text-sm">
        <p className="whitespace-pre-line [overflow-wrap:anywhere] leading-6 text-ink-muted">
          {prompt}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton label="Copy prompt" value={prompt} toastLabel="Prompt copied" />
          {markdown && (
            <CopyButton label="Copy Markdown" value={markdown} toastLabel="Full Markdown copied" />
          )}
          <a className="text-ink underline underline-offset-4" href={path}>
            Open Markdown
          </a>
        </div>
        {open && !markdown && (
          <p role="status" className="text-xs text-ink-muted">
            {markdown === null
              ? "Loading Markdown…"
              : "Could not load a copy. Use Open Markdown to view the source."}
          </p>
        )}
      </div>
    </details>
  );
}
