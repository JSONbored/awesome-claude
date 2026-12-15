import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { __rateLimitTestHooks } from "@/lib/api-security";
import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { readSponsorshipContact } from "@/lib/sponsorship-contact.server";
import { repoRoot } from "./helpers/registry-fixtures";

const origin = "https://heyclau.de";
const email = "placements+website@example.org";

function requestContact(
  headers: Record<string, string> = { origin },
  method = "POST",
  env: Record<string, unknown> = { SPONSORSHIP_CONTACT_EMAIL: email },
) {
  const request = new Request(origin + "/_serverFn/test", { method, headers });
  return runWithCloudflareRuntime(request, env, null, () =>
    readSponsorshipContact(request),
  );
}

describe("sponsorship contact", () => {
  afterEach(() => {
    __rateLimitTestHooks.reset();
    vi.unstubAllEnvs();
  });

  it("only responds to an explicit same-origin POST", async () => {
    expect(await requestContact({ origin }, "GET")).toBeNull();
    expect(await requestContact({})).toBeNull();
    expect(
      await requestContact({ origin: "https://dev.heyclau.de" }),
    ).toBeNull();
    expect(
      await requestContact({ origin, "sec-fetch-site": "cross-site" }),
    ).toBeNull();
    expect(
      await requestContact({ origin, "sec-fetch-site": "same-origin" }),
    ).toBe(email);
    expect(await requestContact()).toBe(email);
  });

  it.each([
    "",
    "bad",
    "name@example.org,other@example.org",
    "name@example.org?cc=other@example.org",
    "name%0d%0abcc@example.org",
    "name@example.org\r\nCc: other@example.org",
  ])(
    "returns no address on missing or malformed configuration (%j)",
    async (value) => {
      vi.stubEnv("SPONSORSHIP_CONTACT_EMAIL", "");
      expect(
        await requestContact({ origin }, "POST", {
          SPONSORSHIP_CONTACT_EMAIL: value,
          BRIEF_REVIEW_EMAIL: "unrelated@example.org",
        }),
      ).toBeNull();
    },
  );

  it("honors both the Worker binding and the per-client limit", async () => {
    const limit = vi.fn().mockResolvedValue({ success: false });
    expect(
      await requestContact({ origin }, "POST", {
        API_STRICT_RATE_LIMIT: { limit },
        SPONSORSHIP_CONTACT_EMAIL: email,
      }),
    ).toBeNull();
    expect(limit).toHaveBeenCalledOnce();
    for (let i = 0; i < 6; i++) expect(await requestContact()).toBe(email);
    expect(await requestContact()).toBeNull();
    expect(
      await requestContact({ origin, "cf-connecting-ip": "192.0.2.1" }),
    ).toBe(email);
  });

  it("keeps delivery settings out of builds and the free review path", () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(repoRoot, file), "utf8");
    const page = read("apps/web/src/routes/advertise.tsx");
    expect(page).toContain('id="contact"');
    expect(page).toContain('<SponsorshipContact topic="sponsorship"');
    expect(page).not.toContain("VITE_HEYCLAUDE_SPONSORSHIP_EMAIL");
    expect(read("apps/web/src/routes/submit.tsx")).not.toContain(
      "SponsorshipContact",
    );
    const contact = read("apps/web/src/components/sponsorship-contact.tsx");
    expect(contact).toContain('createServerFn({ method: "POST" })');
    expect(contact).toContain("private, no-store");
    expect(contact).not.toMatch(
      /publicEnv|trackEvent|SPONSORSHIP_CONTACT_EMAIL/,
    );
    const [build, deploy] = read(".github/workflows/web-deploy.yml").split(
      "- name: Deploy heyclaude-prod",
    );
    expect(build).not.toContain("SPONSORSHIP_CONTACT_EMAIL");
    expect(deploy).toContain("secrets.SPONSORSHIP_CONTACT_EMAIL");
    expect(deploy).toContain("--secrets-file");
  });
});
