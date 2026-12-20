// The status probe: what it checks and the SQL it writes. Pure, so it is tested without a network or a database.
// The runner is scripts/ci/status-probe.mjs; the page that reads the rows is apps/web/src/routes/status.tsx.

const SITE = "https://heyclau.de";
export const STATUS_PROBE_USER_AGENT =
  "status-probe/1 (+https://heyclau.de/status)";
export const STATUS_PROBE_TIMEOUT_MS = 15_000;

/**
 * The services checked. `expect` gets the response status and body and returns a short reason when the answer is
 * wrong, or null when it is right. The ids match STATUS_SERVICES in apps/web/src/lib/status-lib.ts.
 */
export const STATUS_PROBE_SERVICES = [
  {
    id: "site",
    url: `${SITE}/`,
    expect: (status, body) =>
      status !== 200
        ? `HTTP ${status}`
        : body.includes("HeyClaude")
          ? null
          : "unexpected page",
  },
  {
    id: "api",
    url: `${SITE}/api/registry/manifest`,
    expect: (status, body) =>
      status !== 200
        ? `HTTP ${status}`
        : body.trimStart().startsWith("{")
          ? null
          : "not JSON",
  },
  {
    id: "mcp",
    url: `${SITE}/api/mcp`,
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    // A ping reaches the MCP handler without being counted as use (lib/mcp-usage-lib.ts).
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    expect: (status, body) =>
      status !== 200
        ? `HTTP ${status}`
        : body.includes('"result"')
          ? null
          : "no result",
  },
  {
    id: "feeds",
    url: `${SITE}/feed.xml`,
    expect: (status, body) =>
      status !== 200
        ? `HTTP ${status}`
        : body.includes("<rss")
          ? null
          : "not a feed",
  },
  {
    id: "npm",
    url: "https://registry.npmjs.org/@heyclaude/mcp/latest",
    expect: (status, body) =>
      status !== 200
        ? `HTTP ${status}`
        : body.includes('"version"')
          ? null
          : "no version",
  },
];

/** One request to a service: whether it answered correctly, how long it took, and a short reason if not. */
export async function checkService(
  service,
  fetcher = fetch,
  now = () => Date.now(),
) {
  const started = now();
  try {
    const response = await fetcher(service.url, {
      method: service.method ?? "GET",
      headers: {
        "user-agent": STATUS_PROBE_USER_AGENT,
        ...(service.headers ?? {}),
      },
      body: service.body,
      redirect: "follow",
      signal: AbortSignal.timeout(STATUS_PROBE_TIMEOUT_MS),
    });
    const body = await response.text();
    const reason = service.expect(response.status, body);
    return {
      id: service.id,
      ok: reason === null,
      latencyMs: now() - started,
      detail: reason ?? "",
    };
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      /timeout|aborted/i.test(`${error.name} ${error.message}`);
    return {
      id: service.id,
      ok: false,
      latencyMs: now() - started,
      detail: timedOut ? "timeout" : "no response",
    };
  }
}

/** Check a service, and once more after `retryDelayMs` if it failed, so one dropped request is not an outage. */
export async function checkServiceWithRetry(service, options = {}) {
  const {
    fetcher = fetch,
    retryDelayMs = 10_000,
    sleep = defaultSleep,
    now,
  } = options;
  const first = await checkService(service, fetcher, now);
  if (first.ok) return first;
  await sleep(retryDelayMs);
  return checkService(service, fetcher, now);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function text(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function int(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number))
    throw new TypeError(`status-probe: not a number: ${value}`);
  return String(Math.max(0, number));
}

/**
 * The statements that record one probe run: add each result to its day's counts, open an incident for a service
 * that failed and has none open, and close the open incidents of the services that answered.
 */
export function statusProbeStatements(results, nowIso) {
  if (!results.length) return [];
  const day = nowIso.slice(0, 10);
  const rows = results
    .map(
      (r) =>
        `(${text(day)}, ${text(r.id)}, 1, ${r.ok ? 0 : 1}, ${int(r.latencyMs)}, ${text(nowIso)}, ${r.ok ? 1 : 0})`,
    )
    .join(", ");
  const statements = [
    `INSERT INTO status_checks_daily (day, service, checks, failures, latency_ms_total, last_checked_at, last_ok) VALUES ${rows} ` +
      "ON CONFLICT(day, service) DO UPDATE SET checks = checks + excluded.checks, failures = failures + excluded.failures, " +
      "latency_ms_total = latency_ms_total + excluded.latency_ms_total, last_checked_at = excluded.last_checked_at, last_ok = excluded.last_ok",
  ];
  for (const failed of results.filter((r) => !r.ok)) {
    statements.push(
      `INSERT INTO status_incidents (service, started_at, detail) SELECT ${text(failed.id)}, ${text(nowIso)}, ${text(failed.detail.slice(0, 80))} ` +
        `WHERE NOT EXISTS (SELECT 1 FROM status_incidents WHERE service = ${text(failed.id)} AND resolved_at IS NULL)`,
    );
  }
  const recovered = results.filter((r) => r.ok).map((r) => text(r.id));
  if (recovered.length) {
    statements.push(
      `UPDATE status_incidents SET resolved_at = ${text(nowIso)} WHERE resolved_at IS NULL AND service IN (${recovered.join(", ")})`,
    );
  }
  return statements;
}
