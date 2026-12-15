import { createServerFn } from "@tanstack/react-start";
import { Mail } from "lucide-react";
import { useState } from "react";

import { CopyButton } from "@/components/copy-button";

const revealContact = createServerFn({ method: "POST" }).handler(async () => {
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  const { readSponsorshipContact } = await import("@/lib/sponsorship-contact.server");
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("X-Robots-Tag", "noindex, noarchive");
  return readSponsorshipContact(getRequest());
});

const subjects = {
  sponsorship: "HeyClaude sponsorship inquiry",
  tool: "HeyClaude featured tool inquiry",
  job: "HeyClaude featured job inquiry",
};

export function SponsorshipContact({ topic }: { topic: keyof typeof subjects }) {
  const [address, setAddress] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function reveal() {
    if (state === "loading") return;
    setState("loading");
    const result = await revealContact({ signal: AbortSignal.timeout(8000) }).catch(() => null);
    setAddress(result);
    setState(result ? "idle" : "error");
  }

  return (
    <div className="min-w-0 text-sm" aria-live="polite">
      {address ? (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`mailto:${address}?subject=${encodeURIComponent(subjects[topic])}`}
            className="inline-flex min-h-10 min-w-0 items-center gap-2 font-medium text-ink underline underline-offset-4"
            referrerPolicy="no-referrer"
          >
            <Mail aria-hidden className="h-4 w-4 shrink-0" />
            <span className="break-all select-all">{address}</span>
          </a>
          <CopyButton size="md" value={address} label="Copy email" />
        </div>
      ) : (
        <button
          type="button"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 font-medium text-ink hover:border-ink/40 disabled:opacity-60 sm:w-auto"
          disabled={state === "loading"}
          onClick={reveal}
        >
          <Mail aria-hidden className="h-4 w-4" />
          {state === "loading" ? "Loading…" : "Show sponsorship email"}
        </button>
      )}
      {state === "error" && (
        <p className="mt-1 text-sm text-ink-muted">
          Email is unavailable right now. Try again or use the form on this page.
        </p>
      )}
    </div>
  );
}
