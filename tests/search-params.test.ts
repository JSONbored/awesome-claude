import { describe, expect, it } from "vitest";

import {
  flag,
  oneOf,
  searchParams,
  text,
} from "../apps/web/src/lib/search-params";

const read = searchParams(
  { q: "", sort: "new" as "new" | "old", fresh: false, family: "all" },
  { q: text(), sort: oneOf("new", "old"), fresh: flag, family: text(5) },
);

describe("the settings in a page's address", () => {
  it("are read where they are allowed", () => {
    expect(read({ q: "mcp", sort: "old", fresh: true, family: "ai" })).toEqual({
      q: "mcp",
      sort: "old",
      fresh: true,
      family: "ai",
    });
  });

  it("become the default where they are missing or not allowed", () => {
    const defaults = { q: "", sort: "new", fresh: false, family: "all" };
    expect(read({})).toEqual(defaults);
    expect(
      read({ q: { a: 1 }, sort: "best", fresh: "maybe", family: "too long" }),
    ).toEqual(defaults);
    expect(read({ q: ["a"], sort: null, unknown: "x" })).toEqual(defaults);
  });

  it("keep what the router has read as a number or as true", () => {
    expect(read({ q: 365, fresh: "1" })).toMatchObject({
      q: "365",
      fresh: true,
    });
    expect(read({ q: true, fresh: 1 })).toMatchObject({
      q: "true",
      fresh: true,
    });
    expect(read({ fresh: "false" }).fresh).toBe(false);
    expect(read({ fresh: [true] }).fresh).toBe(false);
    expect(read({ fresh: { toString: 1 } }).fresh).toBe(false);
  });
});
