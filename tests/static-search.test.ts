import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import { staticSearchScript } from "../apps/web/src/lib/static-search";
function prepaint(search: string, support = true) {
  const styles: string[] = [];
  const existing = {};
  const document = support ? { adoptedStyleSheets: [existing] } : {};
  let fallback: () => void = () => {};
  runInNewContext(staticSearchScript({ q: "", ids: "" }).children, {
    location: { search },
    URLSearchParams,
    document,
    CSSStyleSheet: class {
      replaceSync(value: string) {
        styles.push(value);
      }
    },
    setTimeout: (fn: () => void) => {
      fallback = fn;
    },
  });
  if (support) expect(document.adoptedStyleSheets?.[0]).toBe(existing);
  return { styles, fallback };
}
it.each(["", "?utm_source=abc", "?q=&other=yes"])(
  "preserves the default list for %s",
  (search) => {
    expect(prepaint(search).styles).toEqual([]);
  },
);
it.each(["?q=mercury", "?ids=mcp/a,mcp/b", "?q=%3Cscript%3E"])(
  "hides stale results for %s until the route is ready",
  (search) => {
    const { styles, fallback } = prepaint(search);
    expect(styles).toHaveLength(1);
    expect(styles[0]).toContain("[data-static-search]");
    expect(styles[0]).toContain("[data-search-loading]");
    expect(styles[0]).not.toMatch(/mercury|mcp|script/);
    fallback();
    expect(styles.at(-1)).toBe("");
  },
);
it("keeps the prerender accessible without constructable sheets", () => {
  expect(prepaint("?q=mercury", false).styles).toEqual([]);
});
