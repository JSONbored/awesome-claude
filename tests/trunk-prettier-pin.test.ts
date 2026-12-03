import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { repoRoot } from "./helpers/registry-fixtures";

// Trunk Check formats with its own pinned Prettier, not the workspace's. When
// the two drifted (Trunk 3.8.3, workspace 3.10.1) the README generator's output
// was refused by Trunk, because the releases disagree about prose escapes.
// Renovate has no manager for .trunk/trunk.yaml, so a regex manager reads the
// pin and the dependency group moves it in the same PR as the npm pins.

const TRUNK_PIN = /^\s*- prettier@(\d+\.\d+\.\d+)\s*$/m;

function read(relative: string) {
  return fs.readFileSync(path.join(repoRoot, relative), "utf8");
}

function trunkPrettier() {
  const match = read(".trunk/trunk.yaml").match(TRUNK_PIN);
  expect(match, ".trunk/trunk.yaml enables no pinned prettier").not.toBeNull();
  return match![1];
}

function npmPrettier(manifest: string) {
  const pkg = JSON.parse(read(manifest));
  return pkg.devDependencies?.prettier ?? pkg.dependencies?.prettier;
}

describe("Trunk's Prettier pin", () => {
  it.each(["package.json", "apps/web/package.json"])(
    "equals the prettier %s pins",
    (manifest) => {
      expect(npmPrettier(manifest), manifest).toBe(trunkPrettier());
    },
  );

  it("is read by a Renovate manager grouped with the npm pins", () => {
    const renovate = JSON.parse(read("renovate.json"));
    const managers = (renovate.customManagers ?? []).filter(
      (manager: { managerFilePatterns?: string[] }) =>
        manager.managerFilePatterns?.some((pattern) =>
          new RegExp(pattern.replace(/^\/|\/$/g, "")).test(".trunk/trunk.yaml"),
        ),
    );
    expect(managers).toHaveLength(1);
    const [manager] = managers;
    expect(manager).toMatchObject({
      customType: "regex",
      depNameTemplate: "prettier",
      datasourceTemplate: "npm",
    });

    const trunkYaml = read(".trunk/trunk.yaml");
    const extracted = manager.matchStrings
      .map((source: string) => trunkYaml.match(new RegExp(source)))
      .find(Boolean);
    expect(extracted?.groups?.currentValue).toBe(trunkPrettier());

    const group = renovate.packageRules.find(
      (rule: { groupName?: string }) => rule.groupName === "dependencies",
    );
    expect(group.matchManagers).toEqual(
      expect.arrayContaining(["npm", "custom.regex"]),
    );
  });
});
