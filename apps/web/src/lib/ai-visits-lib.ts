/**
 * Daily counts of visits from AI tools.
 *
 * Assistants and crawlers fetch pages without running the page's analytics, so
 * the collector never sees them. Each one is counted here instead: one row per
 * day, tool, purpose and site section, with a hit count. Nothing about the
 * caller is kept: no IP address, session, query text or full path.
 */
import type { D1DatabaseLike } from "@/lib/db";

export type AiVisit = {
  /** "crawler" for a tool fetching a page, "referral" for a person arriving from one. */
  kind: "crawler" | "referral";
  operator: string;
  token: string;
  purpose: string;
  /** Whether Cloudflare vouched for the crawler; a bare user-agent can be forged. */
  verified: boolean;
  section: string;
};

// A fixed list, so a caller cannot write arbitrary text into the table.
const SECTIONS = new Set([
  "advertise",
  "agents",
  "api",
  "badge",
  "best",
  "browse",
  "collections",
  "commands",
  "compare",
  "entry",
  "guides",
  "hooks",
  "jobs",
  "llms",
  "llms-full.txt",
  "llms.txt",
  "mcp",
  "plugins",
  "robots.txt",
  "rules",
  "sitemap-live.xml",
  "sitemap.xml",
  "skills",
  "sponsor",
  "stack",
  "statuslines",
  "submit",
  "tools",
  "trending",
]);
const ENTRY_CATEGORIES = new Set([
  "agents",
  "collections",
  "commands",
  "guides",
  "hooks",
  "mcp",
  "plugins",
  "rules",
  "skills",
  "statuslines",
  "tools",
]);
const API_AREAS = new Set(["mcp", "registry"]);

/** The part of the site a path belongs to, from a fixed list; never the path itself. */
export function aiVisitSection(url: string): string {
  let segments: string[];
  try {
    segments = new URL(url).pathname.split("/").filter(Boolean);
  } catch {
    return "other";
  }
  const [first, second] = segments;
  if (first === undefined) return "/";
  if (!SECTIONS.has(first)) return "other";
  if (first === "entry" && second !== undefined && ENTRY_CATEGORIES.has(second)) {
    return `/entry/${second}`;
  }
  if (first === "api" && second !== undefined && API_AREAS.has(second)) {
    return `/api/${second}`;
  }
  return `/${first}`;
}

export function aiVisitDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const UPSERT = `INSERT INTO ai_visits_daily (day, kind, operator, token, purpose, verified, section, hits)
VALUES (?, ?, ?, ?, ?, ?, ?, 1)
ON CONFLICT(day, kind, operator, token, purpose, verified, section) DO UPDATE SET hits = hits + 1`;

/** Add one visit to the day's counts. Never throws: counting must not fail a request. */
export async function recordAiVisit(
  db: D1DatabaseLike | null,
  visit: AiVisit,
  day: string = aiVisitDay(),
): Promise<boolean> {
  if (!db) return false;
  try {
    await db
      .prepare(UPSERT)
      .bind(
        day,
        visit.kind,
        visit.operator,
        visit.token,
        visit.purpose,
        visit.verified ? 1 : 0,
        visit.section,
      )
      .run();
    return true;
  } catch {
    // The table is absent until the migration is applied.
    return false;
  }
}

// A user-agent is free to forge, so the writes one isolate makes are capped:
// a flood of forged crawler requests cannot spend the database's write quota.
export const AI_VISIT_WINDOW_MS = 60_000;
export const MAX_AI_VISITS_PER_WINDOW = 60;
let windowStart = 0;
let windowCount = 0;

function withinWriteBudget(now: number = Date.now()): boolean {
  if (now - windowStart >= AI_VISIT_WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  if (windowCount >= MAX_AI_VISITS_PER_WINDOW) return false;
  windowCount += 1;
  return true;
}

export const __aiVisitsTestHooks = {
  reset() {
    windowStart = 0;
    windowCount = 0;
  },
};

type Deferrer = (promise: Promise<unknown>) => void;
type RuntimeRequest = Request & {
  runtime?: { cloudflare?: { env?: unknown; context?: unknown } };
};

/**
 * A function that counts a visit after the response has gone, or null when the
 * site database or the Worker's waitUntil is missing (local dev, tests).
 */
export function aiVisitRecorder(
  request: Request,
  env: unknown,
  ctx: unknown,
): ((visit: AiVisit) => void) | null {
  // Nitro hands the request on without `env`; the bindings ride on the request.
  const runtime = (request as RuntimeRequest).runtime?.cloudflare;
  const db = ((env ?? runtime?.env) as { SITE_DB?: D1DatabaseLike } | null | undefined)?.SITE_DB;
  if (!db || typeof db.prepare !== "function") return null;
  const context = (ctx ?? runtime?.context) as { waitUntil?: Deferrer } | null | undefined;
  if (typeof context?.waitUntil !== "function") return null;
  const defer = context.waitUntil.bind(context);
  return (visit) => {
    if (withinWriteBudget()) defer(recordAiVisit(db, visit));
  };
}
