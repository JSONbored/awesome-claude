import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { repoRoot } from "./helpers/registry-fixtures";

// Raycast runs extensions on its own bundled Node, and @raycast/api declares
// that runtime's types through its own @types/node dependency (Raycast's API
// changelog moves both together: Node 26.12.1 and @types/node 26.6.5 in
// 2.10.0). The extension's @types/node must describe the same major, or the
// typecheck accepts Node APIs the runtime does not have (or refuses ones it
// does). Renovate holds the pin to that major; this test holds all three
// equal, so a new @raycast/api that moves the runtime reds here until the pin
// and the rule move with it.

const extensionRoot = path.join(repoRoot, "integrations/raycast");

function readJson(file: string) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function major(version: string) {
  const match = version.match(/(\d+)\./);
  expect(match, `no major in ${version}`).not.toBeNull();
  return Number(match![1]);
}

const lock = readJson(path.join(extensionRoot, "package-lock.json"));
const manifest = readJson(path.join(extensionRoot, "package.json"));
const renovate = readJson(path.join(repoRoot, "renovate.json"));

function runtimeMajor() {
  const api = lock.packages["node_modules/@raycast/api"];
  expect(api, "the lock installs no @raycast/api").toBeDefined();
  const declared = api.dependencies?.["@types/node"];
  expect(declared, "@raycast/api declares no @types/node").toBeDefined();
  return major(declared);
}

describe("the Raycast extension's @types/node", () => {
  it("is on the Node major @raycast/api declares for the runtime", () => {
    expect(major(manifest.devDependencies["@types/node"])).toBe(runtimeMajor());
  });

  it("is installed at that major", () => {
    expect(major(lock.packages["node_modules/@types/node"].version)).toBe(
      runtimeMajor(),
    );
  });

  it("is held to that major by Renovate, for this extension only", () => {
    const rules = renovate.packageRules.filter(
      (rule: { matchPackageNames?: string[]; allowedVersions?: string }) =>
        rule.matchPackageNames?.includes("@types/node") &&
        rule.allowedVersions !== undefined,
    );
    expect(rules).toHaveLength(1);
    expect(rules[0].matchFileNames).toEqual([
      "integrations/raycast/package.json",
    ]);
    expect(rules[0].allowedVersions).toBe(`${runtimeMajor()}.x`);
  });
});
