import * as React from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";

/**
 * A terminal command that copies itself: the whole block is one button, the
 * command wraps instead of scrolling sideways, and the copy mark sits inside
 * the block on the right.
 */
export function CommandBlock({
  command,
  className,
  event,
  eventData,
  onCopied,
}: {
  command: string;
  className?: string;
  /** Optional analytics event name sent after a successful copy. */
  event?: string;
  eventData?: Record<string, unknown>;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = React.useState(false);

  return (
    <button
      type="button"
      title="Copy command"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(command);
          setCopied(true);
          if (event) trackEvent(event, eventData);
          onCopied?.();
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Couldn't copy to clipboard");
        }
      }}
      className={cn(
        "group flex w-full cursor-copy items-start gap-3 rounded-xl bg-ink px-4 py-3.5 text-left text-background transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere]">
        <span className="select-none text-accent" aria-hidden>
          ${" "}
        </span>
        {command}
      </code>
      <span
        aria-hidden
        className={cn(
          "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors",
          copied
            ? "bg-accent text-accent-ink"
            : "text-background/60 group-hover:bg-background/10 group-hover:text-background",
        )}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : "Copy command"}
      </span>
    </button>
  );
}
