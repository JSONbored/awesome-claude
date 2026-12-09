import { describe, expect, it } from "vitest";
import { renderLiveSitemap } from "@/lib/live-sitemap-lib";
import { getRobotsPolicy, renderRobotsTxt } from "@/lib/robots-policy-lib";

describe("live sitemap", () => {
  it("includes public job and Brief URLs and excludes expired, closed and draft records", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    const xml = renderLiveSitemap(
      "https://heyclau.de",
      [
        { slug: "open", status: "active", expiresAt: "2026-12-09T13:00:00Z" },
        {
          slug: "expired",
          status: "active",
          expiresAt: "2026-12-09T12:00:00Z",
        },
        { slug: "invalid-expiry", status: "active", expiresAt: "invalid" },
        { slug: "closed", status: "closed" },
      ],
      [
        { number: 10, status: "sent", period_through: "2026-12-04" },
        { number: 11, status: "approved", period_through: "2026-12-07" },
        { number: 12, status: "draft", period_through: "2026-12-08" },
      ],
      now,
    );
    expect(xml).toContain("https://heyclau.de/jobs/open");
    expect(xml).not.toContain("https://heyclau.de/jobs/expired");
    expect(xml).not.toContain("https://heyclau.de/jobs/invalid-expiry");
    expect(xml).not.toContain("https://heyclau.de/jobs/closed");
    expect(xml).toContain("https://heyclau.de/brief/10");
    expect(xml).toContain("https://heyclau.de/brief/11");
    expect(xml).not.toContain("https://heyclau.de/brief/12");
  });

  it("can declare the live sitemap alongside the static one", () => {
    expect(
      renderRobotsTxt(getRobotsPolicy(), [
        "https://heyclau.de/sitemap-live.xml",
      ]),
    ).toContain(
      "Sitemap: https://heyclau.de/sitemap.xml\nSitemap: https://heyclau.de/sitemap-live.xml",
    );
  });
});
