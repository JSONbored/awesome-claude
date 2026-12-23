import { describe, expect, it } from "vitest";

import { createCompareStore } from "@/lib/compare-store";
import { parseEntryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

const entry = (name: string) => parseEntryRef(name) as Entry;
const read = (names: string[]) => ({ entries: names.map(entry), failed: [] });

describe("the selection to compare", () => {
  it("takes its entries at once from a page that has them", () => {
    const { actions } = createCompareStore(() => {
      throw new Error("nothing to read");
    });
    actions.select("mcp/a, mcp/gone,mcp/b", (category, slug) =>
      slug === "gone" ? undefined : entry(`${category}/${slug}`),
    );
    expect(actions.serialize()).toBe("mcp/a,mcp/b");
    actions.select("", entry);
    expect(actions.serialize()).toBe("");
  });

  it("reads only the entries that it does not have yet", async () => {
    const asked: string[][] = [];
    const { actions } = createCompareStore(async (names) => {
      asked.push(names);
      return read(names);
    });
    actions.toggle(entry("mcp/a"));
    await actions.hydrate("mcp/b,mcp/a");
    expect(actions.serialize()).toBe("mcp/b,mcp/a");
    await actions.hydrate("mcp/a");
    expect(actions.serialize()).toBe("mcp/a");
    expect(asked).toEqual([["mcp/b"]]);
  });

  it("says which entries could not be read", async () => {
    const { actions } = createCompareStore(async () => ({
      entries: [entry("mcp/a")],
      failed: ["mcp/b"],
    }));
    expect(await actions.hydrate("mcp/a,mcp/b,mcp/gone")).toEqual(["mcp/b"]);
    expect(actions.serialize()).toBe("mcp/a");
  });

  it("reads no more than a few entries, however long the address is", async () => {
    let asked = 0;
    const { actions } = createCompareStore(async (names) => {
      asked += names.length;
      return read(names);
    });
    await actions.hydrate(
      Array.from({ length: 60 }, (_, i) => `mcp/${i}`).join(),
    );
    expect(asked).toBe(24);
    expect(actions.serialize()).toBe("mcp/0,mcp/1,mcp/2,mcp/3");
  });

  it("keeps an entry that is added while others are being read", async () => {
    let answer = () => {};
    const { actions } = createCompareStore(
      (names) => new Promise((done) => (answer = () => done(read(names)))),
    );
    actions.toggle(entry("mcp/old"));
    const reading = actions.hydrate("mcp/a,mcp/b");
    actions.toggle(entry("mcp/new"));
    answer();
    await reading;
    expect(actions.serialize()).toBe("mcp/a,mcp/b,mcp/new");
  });

  it("is the one that was asked for last, however long another takes", async () => {
    const answer = new Map<string, () => void>();
    const { actions } = createCompareStore(
      (names) =>
        new Promise((done) =>
          answer.set(names.join(), () => done(read(names))),
        ),
    );
    const slow = actions.hydrate("mcp/slow");
    const fast = actions.hydrate("mcp/fast");
    answer.get("mcp/fast")?.();
    await fast;
    answer.get("mcp/slow")?.();
    await slow;
    expect(actions.serialize()).toBe("mcp/fast");

    const late = actions.hydrate("mcp/late");
    actions.clear();
    answer.get("mcp/late")?.();
    await late;
    expect(actions.serialize()).toBe("");
  });
});
