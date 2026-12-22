import { describe, expect, it, vi } from "vitest";

import { lazyArray, lazyObject, lazyProperty } from "@/lib/lazy-value";

// A Worker builds a module's top-level values inside the request that first imports it, so registry-wide values
// built at module load put about a second of CPU on every cold request (Workers Free allows 10 ms).
vi.mock("@/data/entry-normalize", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/data/entry-normalize")>();
  return { ...actual, buildEntry: vi.fn(actual.buildEntry) };
});

describe("lazyArray", () => {
  it("builds nothing until it is read, then builds once", () => {
    const build = vi.fn(() => [3, 1, 2]);
    const list = lazyArray(build);
    expect(build).not.toHaveBeenCalled();

    expect(list.length).toBe(3);
    expect(list[0]).toBe(3);
    expect(list.filter((value) => value > 1)).toEqual([3, 2]);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it("reads as the array it builds", () => {
    const list = lazyArray(() => [{ id: "a" }, { id: "b" }]);
    expect(Array.isArray(list)).toBe(true);
    expect([...list].map((item) => item.id)).toEqual(["a", "b"]);
    expect(Array.from(list)).toHaveLength(2);
    expect(JSON.stringify(list)).toBe('[{"id":"a"},{"id":"b"}]');
    expect(Object.keys(list)).toEqual(["0", "1"]);
    expect(list).toEqual([{ id: "a" }, { id: "b" }]);
    expect(list.find((item) => item.id === "b")).toEqual({ id: "b" });
    expect("1" in list).toBe(true);
    expect(list instanceof Array).toBe(true);
    expect([0].concat(list as never)).toHaveLength(3);
    const seen: string[] = [];
    for (const item of list) seen.push(item.id);
    expect(seen).toEqual(["a", "b"]);
  });

  it("writes through to the built array", () => {
    const list = lazyArray<number>(() => [2, 1]);
    list.sort((a, b) => a - b);
    expect([...list]).toEqual([1, 2]);
    list.push(3);
    list[0] = 9;
    expect([...list]).toEqual([9, 2, 3]);
    Object.defineProperty(list, "3", {
      value: 4,
      configurable: true,
      enumerable: true,
      writable: true,
    });
    delete list[3];
    expect(list.length).toBe(4);
    expect(list[3]).toBeUndefined();
  });
});

describe("lazyObject", () => {
  it("builds nothing until it is read and keeps own methods as written", () => {
    const build = vi.fn(() => ({
      total: 4,
      half: (value: number) => value / 2,
    }));
    const stats = lazyObject(build);
    expect(build).not.toHaveBeenCalled();

    expect(stats.total).toBe(4);
    expect(stats.half(stats.total)).toBe(2);
    expect(Object.keys(stats)).toEqual(["total", "half"]);
    expect({ ...stats }.total).toBe(4);
    expect(Object.getPrototypeOf(stats)).toBe(Object.prototype);
    expect(build).toHaveBeenCalledTimes(1);
  });
});

describe("lazyProperty", () => {
  it("builds its value on the first read and keeps it", () => {
    let built = 0;
    const entry: { name: string; formats?: string[] } = { name: "demo" };
    expect(
      lazyProperty(entry, "formats", () => {
        built += 1;
        return ["json"];
      }),
    ).toBe(entry);
    expect(Object.keys(entry)).toEqual(["name", "formats"]);
    expect(built).toBe(0);

    expect({ ...entry }).toEqual({ name: "demo", formats: ["json"] });
    expect(JSON.stringify(entry)).toBe('{"name":"demo","formats":["json"]}');
    expect(entry.formats).toBe(entry.formats);
    expect(built).toBe(1);
    entry.formats = undefined;
    expect(entry.formats).toBeUndefined();
  });
});

describe("registry data modules", () => {
  it("normalize no entry when imported, only when the entries are read", async () => {
    const normalize = await import("@/data/entry-normalize");
    const entries = await import("@/data/entries");
    await import("@/data/contributors");
    await import("@/data/tools");
    await import("@/data/validators");
    await import("@/data/platforms");
    expect(normalize.buildEntry).not.toHaveBeenCalled();

    expect(entries.ENTRIES.length).toBeGreaterThan(0);
    expect(normalize.buildEntry).toHaveBeenCalledTimes(
      entries.REGISTRY_ENTRIES.length,
    );
    // A second read builds nothing more.
    expect(entries.ENTRIES[0]).toBeTruthy();
    expect(normalize.buildEntry).toHaveBeenCalledTimes(
      entries.REGISTRY_ENTRIES.length,
    );
  });

  it("resolve every best-list pick to a registry entry", async () => {
    const { BEST_LISTS, ENTRIES, entryByRef } = await import("@/data/entries");
    expect(BEST_LISTS.length).toBeGreaterThan(0);
    for (const list of BEST_LISTS) {
      expect(list.picks.length).toBe(list.count);
      for (const pick of list.picks) {
        const [category, slug] = pick.ref.split("/");
        expect(entryByRef(category, slug)).toBeTruthy();
      }
    }
    expect(ENTRIES.length).toBeGreaterThan(BEST_LISTS.length);
  });
});
