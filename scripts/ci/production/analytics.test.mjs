import assert from "node:assert/strict";
import test from "node:test";

import { checkEvent, verdict } from "./analytics.mjs";

const notFound = JSON.stringify({
  error: { message: "Website not found.", code: "bad-request", status: 400 },
});

test("the check event names a site that does not exist and no directory page", () => {
  const { type, payload } = checkEvent();
  assert.equal(type, "event");
  assert.match(payload.website, /^0{8}-0{4}-4000-8000-0{12}$/);
  assert.equal(payload.url, "/__collection-check");
  assert.equal(payload.name, undefined);
});

test("the collector's site lookup passes", () => {
  assert.equal(verdict(400, notFound), null);
});

test("every other answer names what went wrong", () => {
  assert.match(verdict(502, "{}"), /answered 502/);
  assert.match(verdict(404, "{}"), /answered 404/);
  assert.match(verdict(400, "<html>"), /without the collector/);
  assert.match(
    verdict(400, JSON.stringify({ error: { code: "invalid" } })),
    /without the collector/,
  );
  assert.match(verdict(200, JSON.stringify({ beep: "boop" })), /bot/);
  assert.match(verdict(200, JSON.stringify({ cache: "t" })), /does not exist/);
});

test("a verified delivery probe also passes", () => {
  assert.equal(verdict(200, JSON.stringify({ delivery: "verified" })), null);
  assert.match(verdict(200, "{}"), /does not exist/);
});
