import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { repoRoot } from "./helpers/registry-fixtures";

// Pointer-only actions use aria-activedescendant + Enter. Keep them out of the tab order
// so keyboard users are not stranded on onMouseDown-only controls (#5677).
describe("command-bar keyboard focus model (#5677)", () => {
  const source = fs.readFileSync(
    path.join(repoRoot, "apps/web/src/components/command-bar.tsx"),
    "utf8",
  );

  it("keeps mouse-only action buttons out of the tab order", () => {
    const buttons = source.match(/<button[\s\S]*?className=/g) ?? [];
    const pointerButtons = buttons.filter(
      (button) =>
        button.includes("onMouseDown=") && !button.includes("onClick="),
    );
    expect(pointerButtons.length).toBeGreaterThan(0);
    for (const button of pointerButtons)
      expect(button).toContain("tabIndex={-1}");
  });
  it("allows keyboard category selection and submission with the active scope", () => {
    expect(source).toMatch(
      /<select\s+aria-label="Search category"[\s\S]*?onChange=/,
    );
    expect(source).toContain("commandBarSearchDestination(q, quickCat)");
    expect(source).toContain("onClick={submit}");
    expect(source).toContain("!e.shiftKey) activate(active)");
  });
});
