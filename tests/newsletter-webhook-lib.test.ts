import { describe, expect, it } from "vitest";
import { toDiscordContent } from "@/lib/newsletter-webhook-lib";

describe("Resend notifications", () => {
  const data = {
    email: "subscriber@example.com",
    to: ["recipient@example.com"],
    subject: "Example message",
    email_id: "example-id",
  };

  it("keeps successful individual deliveries silent, including broadcasts", () => {
    for (const payload of [
      data,
      { ...data, broadcast_id: "example" },
      undefined,
    ]) {
      expect(
        toDiscordContent({ type: "email.delivered", data: payload }),
      ).toBeNull();
    }
    expect(toDiscordContent({ type: "email.opened" })).toBeNull();
    expect(toDiscordContent({})).toBeNull();
  });

  it.each([
    ["contact.created", "Newsletter subscriber added."],
    ["contact.updated", "Newsletter subscriber updated."],
    ["contact.deleted", "Newsletter subscriber removed."],
    ["email.bounced", "Email bounced. Check the delivery log in Resend."],
    ["email.failed", "Email failed to send. Check the delivery log in Resend."],
  ])(
    "reports %s without disclosing recipient or message data",
    (type, expected) => {
      expect(toDiscordContent({ type, data })).toBe(expected);
    },
  );

  it("distinguishes an unsubscribe from a contact update", () => {
    expect(
      toDiscordContent({
        type: "contact.updated",
        data: { ...data, unsubscribed: true },
      }),
    ).toBe("Newsletter subscriber unsubscribed.");
  });
});
