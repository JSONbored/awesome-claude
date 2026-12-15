import { trackEvent } from "@/lib/analytics";
import { Mail } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { placementContact, type PlacementTopic } from "@/lib/placement-contact";

export function SponsorshipContact({ topic }: { topic: PlacementTopic }) {
  const { address, href } = placementContact(topic);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <a
        href={href}
        onClick={() => trackEvent("placement_email_click", { topic })}
        className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink hover:border-ink/40 sm:flex-none"
        referrerPolicy="no-referrer"
      >
        <Mail aria-hidden className="h-4 w-4 shrink-0" />
        <span className="break-all select-all">{address}</span>
      </a>
      <CopyButton
        size="md"
        className="h-11 w-11"
        value={address}
        label="Copy email"
        event="placement_email_copy"
        eventData={{ topic }}
        iconOnly
      />
    </div>
  );
}
