import { readFileSync } from "node:fs";
import { join } from "node:path";

// Imported by a workflow step that runs before dependencies are installed:
// keep this file free of package imports.

/** The sponsor file holds null, one sponsor, or a list of sponsors. */
export function readReadmeSponsor(contentRoot) {
  return JSON.parse(
    readFileSync(join(contentRoot, "data", "readme-sponsor.json"), "utf8"),
  );
}

export function readmeSponsorList(sponsor) {
  if (sponsor === null) return [];
  return Array.isArray(sponsor) ? sponsor : [sponsor];
}

export function readmeSponsorExpired(sponsor, now = Date.now()) {
  const expiresAt = sponsor?.expiresAt;
  const expires = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  const iso = Number.isFinite(expires) ? new Date(expires).toISOString() : "";
  if (
    !iso ||
    (iso !== expiresAt && iso.replace(/\.000Z$/, "Z") !== expiresAt)
  ) {
    throw new Error("README sponsor must have an expiresAt timestamp in UTC.");
  }
  return now >= expires;
}

/** True when the published README still names a sponsor whose window has ended. */
export function needsReadmeSponsorRemoval(sponsor, readme, now = Date.now()) {
  const line = readme
    .split("\n")
    .find((text) => text.startsWith("**Sponsored by ["));
  if (!line) return false;
  const expired = readmeSponsorList(sponsor).filter((item) =>
    readmeSponsorExpired(item, now),
  );
  // A single sponsor's line is removed whole, whatever name was published.
  if (!Array.isArray(sponsor)) return expired.length > 0;
  return expired.some(
    (item) =>
      typeof item.name === "string" && line.includes(`[${item.name.trim()}](`),
  );
}
