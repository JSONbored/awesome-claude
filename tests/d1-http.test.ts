import { describe, expect, it, vi } from "vitest";

import { d1OverHttp, inlineParams, sqliteLiteral } from "@/lib/d1-http";

describe("sqliteLiteral", () => {
  it("writes each value as a SQLite literal", () => {
    expect(sqliteLiteral(null)).toBe("NULL");
    expect(sqliteLiteral(undefined)).toBe("NULL");
    expect(sqliteLiteral(true)).toBe("1");
    expect(sqliteLiteral(false)).toBe("0");
    expect(sqliteLiteral(42)).toBe("42");
    expect(sqliteLiteral(10n)).toBe("10");
    expect(sqliteLiteral("it's")).toBe("'it''s'");
  });

  it("refuses values it cannot write", () => {
    expect(() => sqliteLiteral(Number.NaN)).toThrow(TypeError);
    expect(() => sqliteLiteral({})).toThrow(TypeError);
  });
});

describe("inlineParams", () => {
  it("binds placeholders outside quoted strings, in order", () => {
    expect(
      inlineParams(
        "SELECT '?' AS q, \"a?\" FROM t WHERE a = ? AND b IN (?, ?)",
        ["x", 1, null],
      ),
    ).toBe("SELECT '?' AS q, \"a?\" FROM t WHERE a = 'x' AND b IN (1, NULL)");
  });

  it("refuses a value count that does not match the placeholders", () => {
    expect(() => inlineParams("SELECT ?", [])).toThrow(RangeError);
    expect(() => inlineParams("SELECT 1", [1])).toThrow(RangeError);
  });
});

describe("d1OverHttp", () => {
  function api(body: unknown, status = 200) {
    return vi.fn(async () => new Response(JSON.stringify(body), { status }));
  }

  it("posts the bound statement and reads first, all and run results", async () => {
    const fetcher = api({
      success: true,
      result: [
        { success: true, results: [{ repo: "a/b" }], meta: { changes: 2 } },
      ],
    });
    const db = d1OverHttp({
      accountId: "acct",
      databaseId: "db",
      apiToken: "token",
      fetcher: fetcher as never,
    });
    const statement = db.prepare("SELECT * FROM t WHERE repo = ?").bind("a/b");
    await expect(statement.first()).resolves.toEqual({ repo: "a/b" });
    await expect(statement.all()).resolves.toEqual({
      results: [{ repo: "a/b" }],
    });
    await expect(statement.run()).resolves.toEqual({
      success: true,
      meta: { changes: 2 },
    });

    const [url, init] = fetcher.mock.calls[0]! as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://api.cloudflare.com/client/v4/accounts/acct/d1/database/db/query",
    );
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token");
    expect(JSON.parse(String(init.body))).toEqual({
      sql: "SELECT * FROM t WHERE repo = 'a/b'",
    });
  });

  it("returns null and empty results for an empty answer", async () => {
    const db = d1OverHttp({
      accountId: "acct",
      databaseId: "db",
      apiToken: "token",
      fetcher: api({ success: true, result: [{ success: true }] }) as never,
    });
    await expect(db.prepare("SELECT 1").bind().first()).resolves.toBeNull();
    await expect(db.prepare("SELECT 1").bind().all()).resolves.toEqual({
      results: [],
    });
    await expect(db.prepare("DELETE FROM t").bind().run()).resolves.toEqual({
      success: true,
      meta: { changes: 0 },
    });
  });

  it("throws with Cloudflare's reason when the API refuses", async () => {
    const denied = d1OverHttp({
      accountId: "acct",
      databaseId: "db",
      apiToken: "token",
      fetcher: api(
        {
          success: false,
          errors: [{ code: 10000, message: "Authentication error" }],
        },
        403,
      ) as never,
    });
    await expect(denied.prepare("SELECT 1").bind().all()).rejects.toThrow(
      "D1 REST API HTTP 403: 10000 Authentication error",
    );
    const garbled = d1OverHttp({
      accountId: "acct",
      databaseId: "db",
      apiToken: "token",
      fetcher: vi.fn(
        async () => new Response("<html>", { status: 502 }),
      ) as never,
    });
    await expect(garbled.prepare("SELECT 1").bind().run()).rejects.toThrow(
      "D1 REST API HTTP 502: no result",
    );
  });
});
