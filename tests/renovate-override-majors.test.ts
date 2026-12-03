import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { repoRoot } from "./helpers/registry-fixtures";

// A pnpm override keyed `name@N` pins the fixed release of major N for the
// consumers whose range asks for that major (js-yaml@3 for gray-matter,
// js-yaml@4 for eslintrc, cross-spawn@7 for eslint). Renovate lists each one
// as a dependency named `name@N` and, left alone, offers the package's newest
// major for it, which would force that major onto those consumers. A rule
// keeps them to updates within their own major.

type Rule = {
  matchManagers?: string[];
  matchDepNames?: string[];
  matchUpdateTypes?: string[];
  enabled?: boolean;
};

const renovate = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "renovate.json"), "utf8"),
);
const overrides: Record<string, string> = parse(
  fs.readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8"),
).overrides;

function majorHoldPatterns() {
  return (renovate.packageRules as Rule[])
    .filter(
      (rule) =>
        rule.enabled === false &&
        rule.matchManagers?.includes("npm") &&
        rule.matchUpdateTypes?.length === 1 &&
        rule.matchUpdateTypes[0] === "major",
    )
    .flatMap((rule) => rule.matchDepNames ?? [])
    .map((name) => {
      const regex = name.match(/^\/(.*)\/([a-z]*)$/);
      return regex ? new RegExp(regex[1], regex[2]) : name;
    });
}

function heldToItsMajor(depName: string) {
  return majorHoldPatterns().some((pattern) =>
    typeof pattern === "string" ? pattern === depName : pattern.test(depName),
  );
}

const majorScoped = Object.keys(overrides).filter((key) =>
  /^@?[^@]+@\d+$/.test(key),
);

describe("major-scoped pnpm overrides", () => {
  it("are read from pnpm-workspace.yaml", () => {
    expect(majorScoped).toEqual(
      expect.arrayContaining(["js-yaml@3", "js-yaml@4", "cross-spawn@7"]),
    );
  });

  it.each(majorScoped)("%s takes no update to another major", (key) => {
    expect(heldToItsMajor(key)).toBe(true);
  });

  it.each(["@scope/pkg@12", "pkg@1"])("the rule covers the form %s", (key) => {
    expect(heldToItsMajor(key)).toBe(true);
  });

  it.each(Object.keys(overrides).filter((key) => !majorScoped.includes(key)))(
    "an unscoped override such as %s keeps its major updates",
    (key) => {
      expect(heldToItsMajor(key)).toBe(false);
    },
  );
});
