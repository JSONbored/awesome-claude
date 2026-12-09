import { readFileSync } from "node:fs";
import { join } from "node:path";

export function readReadmeSponsor(contentRoot) {
  return JSON.parse(
    readFileSync(join(contentRoot, "data", "readme-sponsor.json"), "utf8"),
  );
}

export function hasReadmeSponsorExpired(sponsor, now = Date.now()) {
  if (sponsor === null) return false;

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

export function needsReadmeSponsorRemoval(sponsor, readme, now = Date.now()) {
  return (
    hasReadmeSponsorExpired(sponsor, now) &&
    readme.split("\n").some((line) => line.startsWith("**Sponsored by ["))
  );
}
