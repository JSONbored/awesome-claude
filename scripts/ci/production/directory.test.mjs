import { test } from "node:test";
import assert from "node:assert/strict";
import {
  targets,
  finding,
  reviewNotes,
  readDetail,
  readIndex,
} from "./directory.mjs";

test("maps package hints and public sources to bounded metadata calls", () => {
  assert.deepEqual(
    targets({
      installCommand: "npx -y @example/weather@2.0",
      repoUrl: "https://github.com/example/weather.git",
      documentationUrl: "https://code.claude.com/docs/en/mcp?ref=test",
    }),
    [
      ["GitHub", "https://api.github.com/repos/example/weather"],
      ["npm", "https://registry.npmjs.org/%40example%2Fweather/latest"],
      ["Docs", "https://code.claude.com/docs/en/mcp"],
    ],
  );
  assert.deepEqual(targets({ installCommand: "uvx weather-tools==1.0" }), [
    ["PyPI", "https://pypi.org/pypi/weather-tools/json"],
  ]);
  assert.deepEqual(
    targets({
      websiteUrl: "https://example.com",
      repoUrl: "https://example.org/other",
      installCommand: "npx -y https://example.com/other",
    }),
    [],
  );
});
test("checks distribution names even when the executable has a different name", () => {
  const target = [["PyPI", "https://pypi.org/pypi/example-server/json"]];
  assert.deepEqual(
    targets({ installCommand: "uvx --from example-server example" }),
    target,
  );
  assert.deepEqual(
    targets({ packageUrl: "https://pypi.org/pypi/example-server/json" }),
    target,
  );
  assert.deepEqual(
    targets({
      installCommand:
        "uvx --python 3.13 --from git+https://github.com/example/project example",
    }),
    [],
  );
});
test("distinguishes upstream review signals from unavailable data", () => {
  assert.equal(finding("GitHub", 200, { archived: false }), null);
  assert.equal(finding("GitHub", 200, { archived: true }), "archived");
  assert.equal(
    finding(
      "GitHub",
      200,
      { pushed_at: "2020-03-01" },
      Date.parse("2026-12-01"),
    ),
    "no pushes for two years",
  );
  assert.equal(
    finding("npm", 200, { deprecated: "another package" }),
    "deprecated or yanked",
  );
  assert.equal(
    finding("PyPI", 200, { info: { yanked: true } }),
    "deprecated or yanked",
  );
  assert.equal(finding("Docs", 301), "redirect");
  assert.equal(finding("Docs", 410), "missing");
  assert.equal(finding("Docs", 429), "unavailable (429)");
});
test("surfaces disclosures, billing and capability claims for people to review", () => {
  assert.equal(
    reviewNotes({
      category: "mcp",
      description: "48 read-only tools with a free plan",
    }).length,
    3,
  );
  assert.deepEqual(
    reviewNotes({
      category: "mcp",
      safetyNotes: ["example"],
      privacyNotes: ["example"],
    }),
    [],
  );
});

test("retries a transient read once and reports both attempts", async () => {
  const entry = { category: "mcp", slug: "example" };
  const responses = [
    [500, null],
    [200, { entry }],
  ];
  assert.deepEqual(
    await readDetail("mcp/example", async () => responses.shift()),
    { entry, failures: ["HTTP 500"] },
  );
  assert.deepEqual(
    (
      await readDetail("mcp/example", async () => {
        throw new SyntaxError();
      })
    ).failures,
    ["invalid JSON", "invalid JSON"],
  );
});
test("fails directly on a missing or mismatched listing", async () => {
  for (const [code, expected] of [
    [404, "HTTP 404"],
    [200, "entry identity mismatch"],
  ]) {
    assert.deepEqual(
      await readDetail("mcp/example", async () => [
        code,
        { entry: { category: "mcp", slug: "other" } },
      ]),
      { entry: null, failures: [expected] },
    );
  }
});

test("recovers a temporary index outage and keeps the reason", async () => {
  const index = { count: 1, entries: [{ slug: "example", category: "mcp" }] };
  const responses = [
    [503, null],
    [200, index],
  ];
  assert.deepEqual(await readIndex(async () => responses.shift()), {
    index,
    failures: ["HTTP 503"],
  });
});
test("rejects partial, empty and missing indexes without a retry", async () => {
  for (const index of [
    { count: 1, entries: [] },
    { count: 0, entries: [] },
    { count: 2, entries: [{}] },
    { count: 1, entries: "x" },
    null,
  ]) {
    let calls = 0;
    await assert.rejects(
      readIndex(async () => {
        calls++;
        return [200, index];
      }),
      /incomplete index/,
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    readIndex(async () => [404, null]),
    /HTTP 404$/,
  );
});
test("keeps a failed retry visible and bounded", async () => {
  let calls = 0;
  await assert.rejects(
    readIndex(async () => {
      calls++;
      throw new DOMException("Timeout", "TimeoutError");
    }),
    /timeout then timeout/,
  );
  assert.equal(calls, 2);
});

test("checks exact pins alongside latest without treating ranges or paths as versions", () => {
  assert.deepEqual(
    targets({ installCommand: "npx --yes @example/weather@2.0.4" }).at(-1),
    ["npm pin", "https://registry.npmjs.org/%40example%2Fweather/2.0.4"],
  );
  assert.deepEqual(
    targets({ installCommand: "uvx --from weather==2.1.3 weather-cli" }).at(-1),
    ["PyPI pin", "https://pypi.org/pypi/weather/2.1.3/json"],
  );
  for (const value of [
    "latest",
    "2.x",
    "^2.1.0",
    "1.2.3/extra",
    "1.2.3?token",
    "0.1.2#frag",
    "1.2.3-beta",
  ]) {
    for (const command of ["npx weather@", "uvx weather=="])
      assert.equal(targets({ installCommand: command + value }).length, 1);
  }
});
