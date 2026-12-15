import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { placementContact } from "@/lib/placement-contact";
import { siteConfig } from "@/lib/site";
import { repoRoot } from "./helpers/registry-fixtures";

describe("placement contact", () => {
  it.each([
    ["sponsorship", "sponsors@heyclau.de", "HeyClaude sponsorship inquiry"],
    ["tool", "sponsors@heyclau.de", "HeyClaude featured tool inquiry"],
    ["job", "jobs@heyclau.de", "HeyClaude featured job inquiry"],
  ] as const)(
    "uses one public address and a fixed subject for %s",
    (topic, address, subject) => {
      const contact = placementContact(topic);
      const url = new URL(contact.href);
      expect(contact.address).toBe(address);
      expect(url.protocol).toBe("mailto:");
      expect(url.pathname).toBe(address);
      expect([...url.searchParams]).toEqual([["subject", subject]]);
      expect(url.hash).toBe("");
    },
  );

  it("keeps all previews separate from paid campaign events", () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(repoRoot, "apps/web/src", file), "utf8");
    const page = read("routes/advertise.tsx");
    const preview = page.slice(
      page.indexOf("function PlacementPreview"),
      page.indexOf("function AdvertisePage"),
    );
    expect(preview.match(/<figure /g)).toHaveLength(4);
    expect(preview).toContain("listed tools only");
    expect(preview).not.toMatch(
      /trackEvent|useSponsorImpression|trackSponsorClick/,
    );
    const contact = read("components/sponsorship-contact.tsx");
    expect(contact).toContain('event="placement_email_copy"');
    expect(contact).toContain("placement_email_click");
    expect(page).toContain("placement_form_open");
  });

  it("uses the general alias on About and keeps placements separate from editorial review", () => {
    const route = (name: string) =>
      fs.readFileSync(
        path.join(repoRoot, "apps/web/src/routes", name + ".tsx"),
        "utf8",
      );
    expect(siteConfig.contactEmail).toBe("hello@heyclau.de");
    expect(route("about")).toContain("mailto:${siteConfig.contactEmail}");
    expect(route("advertise")).not.toContain(
      "VITE_HEYCLAUDE_SPONSORSHIP_EMAIL",
    );
    expect(route("advertise")).toContain(
      '<SponsorshipContact topic="sponsorship"',
    );
    expect(route("jobs.post")).toMatch(
      /tier === "featured" && [^]*?<SponsorshipContact topic="job"/,
    );
    expect(route("tools.submit")).toContain(
      'paidInterest && <SponsorshipContact topic="tool"',
    );
    expect(route("submit")).not.toContain("SponsorshipContact");
  });
});
