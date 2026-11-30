import type { D1DatabaseLike, D1RunResult } from "@/lib/db";

// The site's D1 database over Cloudflare's REST API (POST …/d1/database/<id>/query), for the scheduled jobs that run
// in GitHub Actions rather than in the Worker. The token needs Account › D1 › Edit: D1 refuses every write over the
// REST API without it.
//
// Parameters are written into the statement as SQLite literals, so the request carries only `sql`.

type Fetcher = typeof fetch;

type D1HttpOptions = {
  accountId: string;
  databaseId: string;
  apiToken: string;
  fetcher?: Fetcher;
};

type D1HttpResponse = {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: Array<{
    success?: boolean;
    results?: Record<string, unknown>[];
    meta?: { changes?: number };
  }>;
};

/** A value as a SQLite literal: NULL, a finite number, 1/0 for a boolean, or a quoted string. */
export function sqliteLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number" || typeof value === "bigint") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new TypeError(`d1-http: cannot bind ${value}`);
    }
    return String(value);
  }
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  throw new TypeError(`d1-http: cannot bind a ${typeof value}`);
}

/** Replace each `?` outside a quoted SQL string with the next value as a literal. */
export function inlineParams(sql: string, values: readonly unknown[]): string {
  let out = "";
  let next = 0;
  let quote: string | null = null;
  for (const char of sql) {
    if (quote) {
      if (char === quote) quote = null;
      out += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      out += char;
    } else if (char === "?") {
      if (next >= values.length) throw new RangeError("d1-http: too few values for the statement");
      out += sqliteLiteral(values[next]);
      next += 1;
    } else {
      out += char;
    }
  }
  if (next !== values.length) throw new RangeError("d1-http: too many values for the statement");
  return out;
}

export function d1OverHttp({
  accountId,
  databaseId,
  apiToken,
  fetcher = fetch,
}: D1HttpOptions): D1DatabaseLike {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

  async function query(sql: string) {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json" },
      body: JSON.stringify({ sql }),
      signal: AbortSignal.timeout(30_000),
    });
    let payload: D1HttpResponse = {};
    try {
      payload = (await response.json()) as D1HttpResponse;
    } catch {
      payload = {};
    }
    const first = payload.result?.[0];
    if (!response.ok || payload.success === false || !first || first.success === false) {
      const reasons = (payload.errors ?? [])
        .map((error) => `${error.code ?? "?"} ${error.message ?? ""}`.trim())
        .join("; ");
      throw new Error(`D1 REST API HTTP ${response.status}: ${reasons || "no result"}`);
    }
    return first;
  }

  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = inlineParams(sql, values);
          return {
            async first<T = Record<string, unknown>>() {
              const result = await query(statement);
              return ((result.results ?? [])[0] as T | undefined) ?? null;
            },
            async all<T = Record<string, unknown>>() {
              const result = await query(statement);
              return { results: (result.results ?? []) as T[] };
            },
            async run(): Promise<D1RunResult> {
              const result = await query(statement);
              return { success: true, meta: { changes: result.meta?.changes ?? 0 } };
            },
          };
        },
      };
    },
  };
}
