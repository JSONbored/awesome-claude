import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { asCategory } from "@/lib/entry-normalize-lib";
import { CATEGORIES } from "@/types/registry";
import { REGISTRY_CATEGORIES } from "../packages/mcp/src/registry-normalize-lib.js";
import categorySpec from "../packages/registry/src/category-spec.json" with { type: "json" };
import { repoRoot } from "./helpers/registry-fixtures";

// A category that one of these lists does not know fails without a message: the
// site files its entries under tools, the connector calls it unknown, and a pull
// request with only its entries is not validated.
describe("the category lists", () => {
  const all = Object.keys(categorySpec.categories).sort();
  const read = (file: string) =>
    fs.readFileSync(path.join(repoRoot, file), "utf8");

  it("name every category of the registry", () => {
    expect([...categorySpec.categoryOrder].sort()).toEqual(all);
    expect(CATEGORIES.map(({ id }) => id).sort()).toEqual(all);
    expect(all.map(asCategory)).toEqual(all);
    expect([...REGISTRY_CATEGORIES].sort()).toEqual(all);
  });

  it.each(all)("have a folder, an icon and checks for %s", (category) => {
    expect(fs.existsSync(path.join(repoRoot, "content", category))).toBe(true);
    expect(read("scripts/ci/classify-pr-changes.mjs")).toContain(
      `"${category}"`,
    );
    const glyphs = read("apps/web/src/components/category-glyph.tsx");
    // Once with its icon, once with its colour.
    expect(glyphs.match(new RegExp(`^  ${category}: `, "gm"))).toHaveLength(2);
  });
});
