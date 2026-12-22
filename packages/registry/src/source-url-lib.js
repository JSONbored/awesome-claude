/**
 * Pure source URL normalization helpers.
 *
 * Classifies affiliate/tracking query params, strips promotional noise, and
 * canonicalizes submitted source URLs for duplicate comparison. Nothing here
 * touches the network — given the same URL string the output is deterministic.
 *
 * The public surface (`source-url.js` / `@heyclaude/registry/source-url`)
 * re-exports everything below so existing imports stay unchanged.
 */

import { RESERVED_OWNERS } from "./source-repo-lib.js";

export const AFFILIATE_PARAMS = new Set([
  "aff",
  "affiliate",
  "affiliate_id",
  "campaign",
  "coupon",
  "irclickid",
  "partner",
  "partner_id",
  "ref",
  "referral",
  "referral_code",
  "tag",
  "via",
]);

const ANALYTICS_PARAMS = new Set([
  "_hsenc",
  "_hsmi",
  "fbclid",
  "gclid",
  "gclsrc",
  "igshid",
  "mc_cid",
  "mc_eid",
  "msclkid",
  "pk_campaign",
  "pk_kwd",
  "rb_clickid",
  "s_cid",
  "twclid",
  "yclid",
]);

function parseUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

/**
 * Return true when a URL embeds credentials in the userinfo component.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasEmbeddedUrlUserinfo(value) {
  const url = parseUrl(value);
  if (!url) return false;
  return Boolean(url.username || url.password);
}

/**
 * Return true when a URL uses HTTPS without embedded userinfo credentials.
 * Empty values are treated as valid so optional submission fields stay optional.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPublicHttpsUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return true;
  const url = parseUrl(value);
  if (!url) return false;
  return (
    url.protocol === "https:" && url.username === "" && url.password === ""
  );
}

/**
 * Return true when a URL uses HTTP or HTTPS without embedded userinfo.
 * Empty values are treated as valid so optional fields stay optional.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPublicHttpUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return true;
  const url = parseUrl(value);
  if (!url) return false;
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    url.username === "" &&
    url.password === ""
  );
}

/**
 * Return the normalized hostname for a URL, or "" when invalid or credential-bearing.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function publicUrlHostname(value) {
  const url = parseUrl(value);
  if (!url || url.username || url.password) return "";
  return url.hostname.replace(/^www\./i, "").toLowerCase();
}

/**
 * Return the canonical href for a public HTTP(S) URL, or "" when invalid.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function publicHttpUrlHref(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const url = parseUrl(value);
  if (!url || url.username || url.password) return "";
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  return url.href;
}

/**
 * A GitHub login: letters, digits and single hyphens, at most 39 characters,
 * never starting with a hyphen, optionally followed by an app's `[bot]` suffix.
 *
 * GitHub refuses a leading hyphen and two hyphens in a row, and so does this
 * pattern. It accepts one trailing hyphen: GitHub no longer issues such names,
 * but accounts created before that rule keep them (for example `escott-`), and
 * rejecting one rejects a real person's provenance.
 */
export const GITHUB_LOGIN_PATTERN =
  /^(?=[A-Za-z0-9-]{1,39}(?:\[bot\])?$)[A-Za-z0-9](?:-?[A-Za-z0-9])*-?(?:\[bot\])?$/;

/**
 * Return true when a value (optionally prefixed with `@`) is a GitHub login.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isGitHubLogin(value) {
  return GITHUB_LOGIN_PATTERN.test(
    String(value ?? "")
      .trim()
      .replace(/^@/, ""),
  );
}

/**
 * Return true for a single-segment GitHub profile URL without embedded userinfo.
 *
 * The single path segment must be a real account name, not a GitHub product
 * surface: `github.com/features`, `github.com/sponsors`, and `github.com/about`
 * are reserved pages, never user profiles. The reserved set is shared with the
 * repo-URL parser (`RESERVED_OWNERS`) so the two classifiers stay in sync.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPublicGitHubProfileUrl(value) {
  const url = parseUrl(value);
  if (!url) return false;
  const segments = url.pathname.split("/").filter(Boolean);
  const hostname = url.hostname.replace(/^www\./i, "").toLowerCase();
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    hostname === "github.com" &&
    segments.length === 1 &&
    !RESERVED_OWNERS.has(segments[0].toLowerCase())
  );
}

/**
 * Return true when a URL resolves to github.com or a *.github.com host over
 * HTTP(S) and without embedded userinfo. The protocol guard matches the other
 * public-URL validators here (`isPublicHttpUrl`, `publicHttpUrlHref`): a
 * non-http(s) URL such as `ftp://github.com/x` or `ws://raw.github.com/x` is
 * not a public GitHub web URL even though its hostname is a GitHub host.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPublicGitHubHostUrl(value) {
  const url = parseUrl(value);
  if (
    !url ||
    url.username ||
    url.password ||
    (url.protocol !== "https:" && url.protocol !== "http:")
  ) {
    return false;
  }
  const hostname = url.hostname.replace(/^www\./i, "").toLowerCase();
  return hostname === "github.com" || hostname.endsWith(".github.com");
}

function normalizeParamName(name) {
  return String(name ?? "")
    .trim()
    .toLowerCase();
}

/**
 * Return true for affiliate/referral params and the UTM params that the
 * submission validator already treats as promotional source noise.
 *
 * @param {unknown} name
 * @returns {boolean}
 */
export function isAffiliateParam(name) {
  const normalized = normalizeParamName(name);
  return normalized.startsWith("utm_") || AFFILIATE_PARAMS.has(normalized);
}

/**
 * Return true for query params that should not affect source identity.
 *
 * @param {unknown} name
 * @returns {boolean}
 */
export function isTrackingParam(name) {
  const normalized = normalizeParamName(name);
  return isAffiliateParam(normalized) || ANALYTICS_PARAMS.has(normalized);
}

/**
 * Detect whether a URL carries affiliate/referral style params.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasAffiliateParam(value) {
  const text = String(value ?? "").trim();
  if (!text) return false;
  try {
    const url = new URL(text);
    return [...url.searchParams.keys()].some(isAffiliateParam);
  } catch {
    return false;
  }
}

/**
 * True when a URL's path contains an explicit affiliate/referral segment
 * (`/referral/`, `/affiliate/`, `/partners/`, bare `/ref` or `/refer` terminal
 * segment). Query-param checks live in `isAffiliateParam`/`hasAffiliateParam`.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasAffiliatePath(value) {
  const text = String(value ?? "").trim();
  if (!text) return false;
  try {
    const pathname = new URL(text).pathname;
    if (/\/(referral|affiliate|partners?)(?:\/|$)/i.test(pathname)) return true;
    return /^\/(ref|refer)\/?$/i.test(pathname);
  } catch {
    return /\b(affiliate|referral|ref=|via=)\b/i.test(text);
  }
}

/**
 * True when a URL carries any affiliate signal — either a tracked query param
 * (via `isAffiliateParam`) or an affiliate path segment (via `hasAffiliatePath`).
 * This combines the query-param-only `hasAffiliateParam` with path-based checks
 * so both field validators and snippet scanners agree on the same detection.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isLikelyAffiliateUrl(value) {
  return hasAffiliateParam(value) || hasAffiliatePath(value);
}

/**
 * Strip known tracking query params while preserving meaningful params.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function stripTrackingParams(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    const kept = [...url.searchParams.entries()].filter(
      ([key]) => !isTrackingParam(key),
    );
    url.search = "";
    for (const [key, paramValue] of kept) {
      url.searchParams.append(key, paramValue);
    }
    return url.toString();
  } catch {
    return text;
  }
}

// The usual address: https, a lower-case host, and a path with nothing to encode
// and no "." or ".." as a segment. Its canonical form needs no URL parser.
const USUAL =
  /^https:\/\/(?:www\.)?((?!www\.|[^/]*xn--)[a-z0-9][a-z0-9.-]*\.[a-z]{2,})((?:\/(?!\.{1,2}(?:[/#]|$))[\w.~!$&'()*+,;=:@-]+)*)\/*(?:#.*)?$/;

/**
 * Canonical form for comparing submitted source URLs against registry entries.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalizeSourceUrl(value) {
  const text = String(value ?? "").trim();
  // The Worker reads thousands of addresses while it starts.
  const [, host, path] = USUAL.exec(text) ?? [];
  if (host) return `https://${host}${path || "/"}`;
  const stripped = stripTrackingParams(text);
  if (!stripped) return "";
  try {
    const url = new URL(stripped);
    url.username = "";
    url.password = "";
    url.hash = "";
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.replace(/^www\./i, "").toLowerCase();
    // Set the path once: that of "mailto:a/" cannot change, so a loop that waits
    // for the slash to go would never end.
    const { pathname } = url;
    let end = pathname.length;
    while (end > 1 && pathname[end - 1] === "/") end -= 1;
    url.pathname = pathname.slice(0, end);
    const sortedParams = [...url.searchParams.entries()].sort(
      ([left], [right]) => left.localeCompare(right),
    );
    url.search = "";
    for (const [key, paramValue] of sortedParams) {
      url.searchParams.append(key, paramValue);
    }
    return url.toString();
  } catch {
    return stripped.toLowerCase();
  }
}
