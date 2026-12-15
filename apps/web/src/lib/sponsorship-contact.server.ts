import { z } from "zod";

import { enforceRateLimit } from "@/lib/api/router-lib";
import { isAllowedOrigin } from "@/lib/api-security";
import { getEnvString } from "@/lib/cloudflare-env.server";

const policy = {
  rateLimit: {
    scope: "sponsorship-contact",
    limit: 6,
    windowMs: 60_000,
    binding: "API_STRICT_RATE_LIMIT",
  },
} as const;

// Discourage passive harvesting. Anyone deliberately using the contact button
// can see the address, so only expose this dedicated contact setting.
export async function readSponsorshipContact(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (
    request.method !== "POST" ||
    request.headers.get("origin") !== new URL(request.url).origin ||
    (site && site !== "same-origin") ||
    !isAllowedOrigin(request) ||
    (await enforceRateLimit(policy, request))
  ) {
    return null;
  }

  const address = getEnvString("SPONSORSHIP_CONTACT_EMAIL");
  if (!z.email().safeParse(address).success || /[%?#&]/.test(address)) return null;
  return address;
}
