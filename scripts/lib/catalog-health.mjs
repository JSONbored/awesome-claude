import { createHash } from "node:crypto";
import { referralLinks } from "./destination-scan.mjs";

// Keep only change indicators. Page text, query strings and partner IDs stay out of reports.
function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}
export function pageSignals(text, destination) {
  const signals = {};
  if (!text) return signals;
  if (referralLinks(text).length) signals.links = true;
  if (
    destination === "github.com" &&
    /This repository was archived by the owner|This repository has been archived/i.test(
      text,
    )
  )
    signals.archived = true;
  const prices = [
    ...new Set(
      text.match(
        /(?:[$€£]\d{1,5}(?:\.\d{1,4})?\s*(?:\/|per\s+)(?:mo(?:nth)?|year|request|call|credit)|\b\d{1,6} (?:free |monthly )?credits?\b)/gi,
      ) || [],
    ),
  ].sort();
  if (prices.length) {
    signals.prices = digest(prices.join("|"));
    signals.amounts = prices
      .slice(0, 40)
      .map((price) => digest(price.toLowerCase().replace(/\s/g, "")));
  }
  try {
    const manifest = JSON.parse(text);
    if (
      Array.isArray(manifest?.tools) &&
      manifest.tools.every((tool) => typeof tool?.name === "string")
    ) {
      signals.toolCount = manifest.tools.length;
      signals.tools = digest(
        manifest.tools
          .map((tool) => tool.name)
          .sort()
          .join("|"),
      );
    }
  } catch {
    /* An ordinary page. */
  }
  return signals;
}
export function healthReport(
  entries,
  results,
  previous = {},
  now = Date.now(),
) {
  const snapshot = Object.create(null),
    findings = [];
  const report = (entry, reason) => findings.push({ entry, reason });
  const claims = new Map();
  for (const entry of entries) {
    const copy = [
      entry.description,
      entry.cardDescription,
      ...(Array.isArray(entry.prerequisites) ? entry.prerequisites : []),
    ].join(" ");
    claims.set(entry.category + "/" + entry.slug, {
      count: Number(copy.match(/\b(\d{1,4}) (?:read-only )?tools\b/i)?.[1]),
      prices: pageSignals(copy, "").amounts,
    });
    const date = Date.parse(entry.reviewedAt || entry.verifiedAt);
    if (Number.isFinite(date) && now - date > 365 * 86400000)
      report(entry.category + "/" + entry.slug, "Recheck dated evidence");
  }
  for (const row of results) {
    if (row.target.kind !== "link") continue;
    const entry = row.category + "/" + row.slug;
    const key = digest(entry + " " + row.target.url);
    const before = previous[key];
    if (!row.signals) {
      if (before) snapshot[key] = before;
      continue;
    }
    const current = row.signals;
    snapshot[key] = current;
    const claim = claims.get(entry);
    if (
      claim?.count &&
      current.toolCount != null &&
      current.toolCount !== claim.count
    )
      report(entry, "Check published tool count");
    if (
      claim?.prices &&
      current.amounts &&
      !claim.prices.some((price) => current.amounts.includes(price))
    )
      report(entry, "Compare listed costs with source");
    if (current.archived) report(entry, "Archived source");
    if (current.links && !before?.links)
      report(entry, "Inspect possible referral destinations");
    if (before)
      for (const [field, reason] of [
        ["prices", "Review pricing language"],
        ["tools", "Review tool manifest"],
      ]) {
        if (
          (before[field] || current[field]) &&
          before[field] !== current[field]
        )
          report(entry, reason);
      }
  }
  return { snapshot, findings };
}
export async function inspectPage(response) {
  if (
    !response.ok ||
    !response.body ||
    !/html|text|json/i.test(response.headers.get("content-type") || "")
  )
    return;
  const reader = response.body.getReader();
  const chunks = [];
  let remaining = 240000;
  try {
    while (remaining > 0) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value.subarray(0, remaining));
      remaining -= value.length;
    }
    return pageSignals(
      Buffer.concat(chunks).toString("utf8"),
      new URL(response.url).hostname,
    );
  } catch {
    return undefined;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
