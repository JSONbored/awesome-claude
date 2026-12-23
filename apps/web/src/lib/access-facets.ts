import type { Entry } from "@/types/registry";

// These are declared capabilities. Do not infer access or safety from a missing disclosure.
export const accessGroups = [
  ["Connection", { "run:stdio": "Local process", "run:remote": "Remote HTTP / SSE" }],
  [
    "Credentials",
    { "auth:oauth": "OAuth", "auth:key": "API key mentioned", "auth:none": "No key required" },
  ],
  [
    "Cost",
    {
      "cost:metered": "Usage pricing",
      "cost:subscription": "Subscription",
      "cost:free": "Free access",
    },
  ],
  ["Operations", { "access:read": "Read-only declared", "access:write": "Writes disclosed" }],
  [
    "Evidence",
    {
      "has:example": "Usage example",
      "has:review": "Maintainer review",
      "has:package": "Verified package",
    },
  ],
] as const;
const keys = new Set(accessGroups.flatMap(([, items]) => Object.keys(items)));
export function splitAccessQuery(query: string) {
  const selected: string[] = [];
  const rest = query.split(/\s+/).filter((word) => {
    if (!keys.has(word.toLowerCase())) return true;
    selected.push(word.toLowerCase());
    return false;
  });
  return { selected, text: rest.join(" ").trim() };
}
export function changeAccessQuery(query: string, group: object, key: string) {
  const { text, selected } = splitAccessQuery(query);
  return [text, ...selected.filter((s) => !Object.hasOwn(group, s)), key].filter(Boolean).join(" ");
}

const cache = new WeakMap<Entry, Set<string>>();
export function accessFacets(entry: Entry) {
  const existing = cache.get(entry);
  if (existing) return existing;
  const result = new Set<string>(entry.access);
  if (entry.access) {
    cache.set(entry, result);
    return result;
  }
  const notes = [
    entry.safetyNotes || entry.safetyNotesList?.join(" "),
    entry.privacyNotes || entry.privacyNotesList?.join(" "),
  ].join(" ");
  const requirements = [...(entry.prerequisites ?? []), entry.pricingModel, entry.description].join(
    " ",
  );
  if (entry.category === "mcp" && entry.configSnippet) {
    try {
      const servers = JSON.parse(entry.configSnippet)?.mcpServers;
      for (const server of Object.values(servers || {}) as Record<string, unknown>[]) {
        if (typeof server?.command === "string" && server.command.trim()) result.add("run:stdio");
        if (
          typeof server?.url === "string" &&
          /^https?:\/\//i.test(server.url) &&
          !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(server.url)
        )
          result.add("run:remote");
      }
    } catch {
      /* Leave unstructured examples unclassified. */
    }
  }
  if (!/\bno oauth\b/i.test(requirements) && /\boauth\b/i.test(requirements))
    result.add("auth:oauth");
  if (/\bno (?:account (?:or |and )?)?(?:api )?key\b|\bkeyless\b/i.test(requirements))
    result.add("auth:none");
  else if (/\bapi key\b/i.test(requirements)) result.add("auth:key");
  if (
    /\b(?:metered|pay.as.you.go|prepaid|billable|per (?:call|request)|consumes? credits?|paid credits?)\b/i.test(
      requirements + " " + notes,
    )
  )
    result.add("cost:metered");
  if (
    /\b(?:subscription|paid plan|monthly plan|per month)\b/i.test(
      requirements.replace(/\bno (?:paid )?(?:subscription|plan)/gi, ""),
    )
  )
    result.add("cost:subscription");
  if (
    entry.pricingModel === "free" ||
    /\b(?:free tier|free plan|free access|free and open.source|free to use)\b/i.test(
      requirements.replace(/\bno free (?:tier|plan|access)/gi, ""),
    )
  )
    result.add("cost:free");
  if (
    /\b(?:can|may|will|tools? (?:that|to)) (?:also )?(?:publish|send messages|write|update|delete|modify|create|edit)\b|\bwrite (?:tools?|permissions?|access)\b/i.test(
      notes.replace(/\b(?:without|no) write (?:tools?|permissions?|access)/gi, ""),
    )
  )
    result.add("access:write");
  else if (
    /\b(?:all (?:\w+ )?tools are |strictly |server is |^|\. )read.only\b/i.test(notes.trim()) &&
    !/\b(?:write|post|delete|modify|send|change|update|create|edit|publish)\b/i.test(notes)
  )
    result.add("access:read");
  if (entry.usageSnippet?.trim()) result.add("has:example");
  if (
    entry.reviewedBy &&
    entry.maintainerReviewDate &&
    Number.isFinite(Date.parse(entry.maintainerReviewDate))
  )
    result.add("has:review");
  if (entry.packageVerified || entry.trustSignals?.packageVerified) result.add("has:package");
  cache.set(entry, result);
  return result;
}
