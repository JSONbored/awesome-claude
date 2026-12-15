import { isPublicHttpsUrl } from "@heyclaude/registry/source-url";
import { listingLeadBodySchema } from "@/lib/api/listing-lead-schema";

export type ListingLeadPayload = {
  kind: "job" | "tool" | "claim";
  tierInterest?: "free" | "standard" | "featured" | "sponsored";
  contactName: string;
  contactEmail: string;
  companyName: string;
  listingTitle: string;
  websiteUrl?: string;
  applyUrl?: string;
  message?: string;
};

class LeadFormError extends Error {
  constructor(
    readonly hint: string,
    message = hint,
  ) {
    super(message);
  }
}

export function listingLeadError(cause: unknown) {
  return cause instanceof LeadFormError
    ? cause.hint
    : "We couldn’t confirm receipt. Your entries are still in this tab. Try again or email us.";
}

function checkLead(payload: ListingLeadPayload) {
  const parsed = listingLeadBodySchema.safeParse(payload);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0];
    switch (field) {
      case "contactName":
        return payload.kind === "job"
          ? "Enter a company name of up to 120 characters."
          : "Use a contact name of up to 120 characters.";
      case "contactEmail":
        return "Enter an email address with a full domain, such as name@example.com.";
      case "companyName":
        return "Enter a company or project name of up to 160 characters.";
      case "listingTitle":
        return "Enter a title of up to 180 characters.";
      case "websiteUrl":
      case "applyUrl":
        return "Shorten the URL to 2,048 characters or fewer.";
      case "message": {
        const excess = (payload.message?.trim().length ?? 0) - 4000;
        return `Shorten the details by ${excess} ${excess === 1 ? "character" : "characters"}. The complete message can contain up to 4,000 characters.`;
      }
      default:
        return "Check the listing details before submitting.";
    }
  }
  const { kind, websiteUrl, applyUrl } = parsed.data;
  if (kind === "job" && (!applyUrl || !isPublicHttpsUrl(applyUrl)))
    return "Use a public HTTPS link for the application page.";
  if (kind !== "job" && (!websiteUrl || !isPublicHttpsUrl(websiteUrl)))
    return kind === "claim"
      ? "Add a public HTTPS proof link or a GitHub repository in owner/repo format."
      : "Use a public HTTPS link for the product or company website.";
  return null;
}

export async function submitListingLead(payload: ListingLeadPayload) {
  const hint = checkLead(payload);
  if (hint) throw new LeadFormError(hint);
  const response = await fetch("/api/listing-leads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    if (response.status === 429)
      throw new LeadFormError(
        "Too many requests. Keep this tab open and try again later.",
        "Lead intake returned 429",
      );
    throw new Error(`Lead intake returned ${response.status}`);
  }
  return response;
}
