import { useState, type ReactNode } from "react";
import { trackEvent } from "@/lib/analytics";
import { Mail } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { placementContact, type PlacementTopic } from "@/lib/placement-contact";

// The served page carries no address and no mailto link, so a crawler reading
// the markup finds nothing to collect. The address is written into the page,
// and the visitor's mail app opened, only once they ask for it.
export function EmailReveal({
  address,
  href,
  label = "Email us",
  className,
  onOpen,
  children,
}: {
  address: string;
  href: string;
  label?: string;
  className?: string;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        onOpen?.();
        setShown(true);
        window.location.href = href;
      }}
    >
      {children}
      <span className={shown ? "break-all" : undefined}>{shown ? address : label}</span>
    </button>
  );
}

export function SponsorshipContact({ topic }: { topic: PlacementTopic }) {
  const { address, href } = placementContact(topic);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <EmailReveal
        address={address}
        href={href}
        onOpen={() => trackEvent("placement_email_click", { topic })}
        className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink hover:border-ink/40 sm:flex-none"
      >
        <Mail aria-hidden className="h-4 w-4 shrink-0" />
      </EmailReveal>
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
