import { describe, expect, it } from "vitest";
import {
  campaignChoices,
  PACKAGE_NAME,
  sponsorshipMessage,
  sponsorshipEmailDraft,
} from "@/lib/sponsorship-inquiry";

describe("sponsorship inquiry", () => {
  it("keeps all campaign details optional and skips unrecognized selections", () => {
    const form = new FormData();
    expect(sponsorshipMessage(form)).toBe(`Plan: ${PACKAGE_NAME}`);
    form.set("goal", "unknown");
    form.set("request", "unknown");
    form.set("timing", "");
    form.set("launch", "  ");
    expect(sponsorshipMessage(form)).toBe(`Plan: ${PACKAGE_NAME}`);
    expect(sponsorshipEmailDraft(form)).not.toContain("unknown");
  });

  it("keeps a single set of details for the lead and the email fallback", () => {
    const form = new FormData();
    for (const { name, options } of campaignChoices) form.set(name, options[0]);
    form.set("launch", "  Existing notes\n\nExample — Release notes.  ");
    form.set("contactName", "Private name");
    form.set("email", "private@example.org");
    form.set("company", "Example");
    form.set("website", "https://example.org");
    form.set("preview", "Unapproved preview");
    const message = sponsorshipMessage(form);
    expect(message).toContain("Inquiry type: Pricing details");
    expect(message).toContain("Campaign goal: Introduce a product");
    expect(message).toContain("Preferred start: Next available opening");
    expect(message).toContain(
      "Launch context: Existing notes\n\nExample — Release notes.",
    );
    const email = sponsorshipEmailDraft(form);
    expect(email).toContain(message);
    expect(email).toContain("Example — https://example.org");
    expect(email).not.toMatch(/private|unapproved/i);
    form.set("launch", "x".repeat(4001));
    expect(sponsorshipMessage(form)).toContain("x".repeat(4001));
  });
});
