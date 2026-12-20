import assert from "node:assert/strict";
import test from "node:test";

import { checkEvent, verdict } from "./analytics.mjs";

test("the check event targets the dedicated site and never a directory page", () => {
  const { type, payload } = checkEvent("11111111-2222-3333-4444-555555555555");
  assert.equal(type, "event");
  assert.equal(payload.website, "11111111-2222-3333-4444-555555555555");
  assert.equal(payload.url, "/__collection-check");
  assert.equal(payload.name, undefined);
});

test("a recorded event passes", () => {
  assert.equal(
    verdict(200, JSON.stringify({ cache: "t", sessionId: "s", visitId: "v" })),
    null,
  );
});

test("every other answer names what went wrong", () => {
  assert.match(verdict(502, "{}"), /answered 502/);
  assert.match(verdict(200, "<html>"), /without JSON/);
  assert.match(verdict(200, "null"), /without an object/);
  assert.match(verdict(200, JSON.stringify({ beep: "boop" })), /bot/);
  assert.match(
    verdict(200, JSON.stringify({ cache: "t" })),
    /did not return a session/,
  );
});
