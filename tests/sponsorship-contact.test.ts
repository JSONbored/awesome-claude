import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  addPlacementDraft,
  placementDraft,
  placementLimits,
} from "@/lib/placement-preview";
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

  it("publishes a single sponsorship page and retains bookmarked sections", () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(repoRoot, "apps/web/src/routes", file), "utf8");
    const page = read("sponsor.tsx");
    expect(page.match(/<form\b/g)).toHaveLength(1);
    for (const id of ["media-kit", "contact", "sponsorship-form"]) {
      expect(page).toContain(`id="${id}"`);
    }
    expect(page).toContain('href="https://github.com/sponsors/JSONbored"');
    const sitemap = read("sitemap[.]xml.ts");
    expect(sitemap).toContain('"/sponsor"');
    for (const alias of ["advertise", "sponsors"]) {
      expect(sitemap).not.toContain(`"/${alias}"`);
      const route = read(alias + ".tsx");
      expect(route).toContain('to: "/sponsor"');
      expect(route).toContain("hash: location.hash");
      expect(route).toContain("search: true");
    }
  });

  it("keeps all previews separate from paid campaign events", () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(repoRoot, "apps/web/src", file), "utf8");
    const page = read("routes/sponsor.tsx");
    const preview = page.slice(
      page.indexOf("function PlacementPreview"),
      page.indexOf("function SponsorPage"),
    );
    expect(preview.match(/<figure /g)).toHaveLength(4);
    expect(preview).toContain("listed tools only");
    expect(preview).not.toMatch(
      /trackEvent|useSponsorImpression|trackSponsorClick|localStorage|sessionStorage|fetch\(|submitListingLead|dangerouslySetInnerHTML|URLSearchParams/,
    );
    const contact = read("components/sponsorship-contact.tsx");
    // The address reaches the page only on request: no link carries it.
    expect(contact).not.toMatch(/<a\b/);
    expect(contact).toContain("window.location.href = href");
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
    expect(route("about")).toContain("address={siteConfig.contactEmail}");
    expect(route("about")).not.toContain(
      '<a className="text-ink underline" href={`mailto:',
    );
    expect(route("sponsor")).not.toContain("VITE_HEYCLAUDE_SPONSORSHIP_EMAIL");
    expect(route("sponsor")).toContain(
      '<SponsorshipContact topic="sponsorship"',
    );
    expect(route("jobs.post")).toMatch(
      /tier === "featured" && [^]*?<SponsorshipContact topic="job"/,
    );
    expect(route("tools.submit")).toContain('to="/sponsor"');
    expect(route("tools.submit")).not.toContain('value="featured"');
    expect(route("tools.submit")).not.toContain('value="sponsored"');
    expect(route("submit")).not.toContain("SponsorshipContact");
  });
});

describe("placement preview", () => {
  it("uses only complete draft copy within the placement limits", () => {
    expect(placementDraft(" ", "First line")).toBe("");
    expect(placementDraft("App", " ")).toBe("");
    const name = "n".repeat(placementLimits.name);
    const line = "x".repeat(placementLimits.description);
    expect(placementDraft(name, line)).toBe(`${name} — ${line}`);
    expect(placementDraft(name + "x", line)).toBe("");
    expect(placementDraft(name, line + "x")).toBe("");
  });

  it("preserves notes and adds a draft only once", () => {
    const draft = placementDraft(" Example ", " Compare release notes. ");
    expect(draft).toBe("Example — Compare release notes.");
    expect(addPlacementDraft("", draft)).toBe(draft);
    expect(addPlacementDraft("Keep this", "")).toBe("Keep this");
    const notes = addPlacementDraft("Keep this", draft);
    expect(notes).toBe("Keep this\n\n" + draft);
    expect(addPlacementDraft(notes, draft)).toBe(notes);
    expect(addPlacementDraft(notes + "\nOne more line", draft)).toBe(
      notes + "\nOne more line",
    );
  });
});
