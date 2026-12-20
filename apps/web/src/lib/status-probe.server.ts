import { getSiteDb, type D1DatabaseLike } from "@/lib/db";
import { STATUS_SERVICES } from "@/lib/status-lib";

/**
 * The status probe: the Worker's own cron (plugins/status-probe-scheduled.ts) requests each public service and
 * records the result in D1 for the status page. The Worker reaches its own domain over the public network
 * (`global_fetch_strictly_public` in wrangler.jsonc), so a check takes the path a visitor's request takes.
 */
export const STATUS_PROBE_CRON = "*/10 * * * *";
export const STATUS_PROBE_USER_AGENT = "heyclaude-status-probe/1 (+https://heyclau.de/status)";
export const STATUS_PROBE_TIMEOUT_MS = 10_000;
const SITE = "https://heyclau.de";

type ServiceId = (typeof STATUS_SERVICES)[number]["id"];

type ProbeTarget = {
  url: string;
  /** What the response's content type must contain. */
  type: string;
  method?: "POST";
  headers?: Record<string, string>;
  body?: string;
  /** Check the response payload. Only set for small answers: reading a large body costs the cron its 10 ms of CPU. */
  checkBody?: (body: string) => boolean;
};

export const STATUS_PROBE_TARGETS: Record<ServiceId, ProbeTarget> = {
  site: { url: `${SITE}/`, type: "text/html" },
  api: { url: `${SITE}/api/registry/manifest`, type: "json" },
  mcp: {
    url: `${SITE}/api/mcp`,
    type: "",
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      // Keep synthetic calls out of usage counts and MCP Analytics.
      dnt: "1",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "about", arguments: {} },
    }),
    checkBody(body) {
      try {
        const { result } = JSON.parse(body);
        return result?.isError === false && result.structuredContent?.ok === true;
      } catch {
        return false;
      }
    },
  },
  feeds: { url: `${SITE}/feed.xml`, type: "xml" },
  npm: { url: "https://registry.npmjs.org/@heyclaude/mcp/latest", type: "json" },
};

export type StatusProbeResult = { id: string; ok: boolean; latencyMs: number; detail: string };

type ProbeOptions = {
  fetcher?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  retryDelayMs?: number;
};

/** One request to a service: whether it answered correctly, how long it took, and a short reason if not. */
export async function checkService(
  id: ServiceId,
  { fetcher = fetch, now = Date.now }: ProbeOptions = {},
): Promise<StatusProbeResult> {
  const target = STATUS_PROBE_TARGETS[id];
  const started = now();
  let detail = "";
  try {
    const response = await fetcher(target.url, {
      method: target.method ?? "GET",
      headers: { "user-agent": STATUS_PROBE_USER_AGENT, ...target.headers },
      body: target.body,
      signal: AbortSignal.timeout(STATUS_PROBE_TIMEOUT_MS),
    });
    if (response.status !== 200) detail = `HTTP ${response.status}`;
    else if (!(response.headers.get("content-type") ?? "").includes(target.type))
      detail = "unexpected content type";
    else if (target.checkBody && !target.checkBody(await response.text()))
      detail = "unexpected answer";
    if (!response.bodyUsed) await response.body?.cancel().catch(() => undefined);
  } catch (error) {
    const timedOut =
      error instanceof Error && /timeout|abort/i.test(`${error.name} ${error.message}`);
    detail = timedOut ? "timeout" : "no response";
  }
  return { id, ok: detail === "", latencyMs: Math.max(0, now() - started), detail };
}

/** Check a service, and once more after a pause if it failed, so one dropped request is not an outage. */
export async function checkServiceWithRetry(
  id: ServiceId,
  options: ProbeOptions = {},
): Promise<StatusProbeResult> {
  const first = await checkService(id, options);
  if (first.ok) return first;
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  await sleep(options.retryDelayMs ?? 5_000);
  return checkService(id, options);
}

const COUNT_SQL =
  "INSERT INTO status_checks_daily (day, service, checks, failures, latency_ms_total, last_checked_at, last_ok) " +
  "VALUES (?, ?, 1, ?, ?, ?, ?) ON CONFLICT(day, service) DO UPDATE SET checks = checks + 1, " +
  "failures = failures + excluded.failures, latency_ms_total = latency_ms_total + excluded.latency_ms_total, " +
  "last_checked_at = excluded.last_checked_at, last_ok = excluded.last_ok";
const OPEN_SQL =
  "INSERT INTO status_incidents (service, started_at, detail) SELECT ?, ?, ? " +
  "WHERE NOT EXISTS (SELECT 1 FROM status_incidents WHERE service = ? AND resolved_at IS NULL)";
const CLOSE_SQL =
  "UPDATE status_incidents SET resolved_at = ? WHERE service = ? AND resolved_at IS NULL";

/**
 * Record one probe run: add each result to its day's counts, open an incident for a service that failed and has
 * none open, and close the open incident of a service that answered.
 */
export async function recordStatusChecks(
  db: D1DatabaseLike,
  results: StatusProbeResult[],
  nowIso: string,
) {
  const day = nowIso.slice(0, 10);
  for (const result of results) {
    await db
      .prepare(COUNT_SQL)
      .bind(day, result.id, result.ok ? 0 : 1, result.latencyMs, nowIso, result.ok ? 1 : 0)
      .run();
    if (result.ok) await db.prepare(CLOSE_SQL).bind(nowIso, result.id).run();
    else
      await db
        .prepare(OPEN_SQL)
        .bind(result.id, nowIso, result.detail.slice(0, 80), result.id)
        .run();
  }
}

/** Check every service and record the results. Returns them, or null when the database binding is missing. */
export async function runStatusProbe(
  options: ProbeOptions & { db?: D1DatabaseLike | null; nowIso?: string } = {},
): Promise<StatusProbeResult[] | null> {
  const db = options.db === undefined ? getSiteDb() : options.db;
  if (!db) return null;
  const results = await Promise.all(
    STATUS_SERVICES.map((service) => checkServiceWithRetry(service.id, options)),
  );
  await recordStatusChecks(db, results, options.nowIso ?? new Date().toISOString());
  return results;
}
