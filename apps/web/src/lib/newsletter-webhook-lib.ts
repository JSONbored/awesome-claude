// Pure helpers for the newsletter (Resend) webhook route: decide whether an
// event is notify-worthy and render its Discord message. Split out of the route
// so the event-type routing can be unit-tested without the handler.

export type ResendEvent = {
  type?: string;
  data?: Record<string, unknown>;
};

// Individual delivery receipts include transactional messages. Only the
// scheduled sender knows when an approved Weekly Brief has been sent.
export function toDiscordContent(event: ResendEvent): string | null {
  switch (event.type) {
    case "contact.created":
      return "Newsletter subscriber added.";
    case "contact.updated":
      return event.data?.unsubscribed === true
        ? "Newsletter subscriber unsubscribed."
        : "Newsletter subscriber updated.";
    case "contact.deleted":
      return "Newsletter subscriber removed.";
    case "email.bounced":
      return "Email bounced. Check the delivery log in Resend.";
    case "email.failed":
      return "Email failed to send. Check the delivery log in Resend.";
    default:
      return null;
  }
}
