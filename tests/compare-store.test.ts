import { describe, expect, it } from "vitest";

import { createCompareStore } from "@/lib/compare-store";
import { parseEntryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

const named = (param: string) =>
  param.split(",").map((ref) => parseEntryRef(ref) as Entry);

describe("the selection to compare", () => {
  it("reads only the entries that it does not have yet", async () => {
    const asked: string[] = [];
    const { actions } = createCompareStore(async (param) => {
      asked.push(param);
      return named(param);
    });
    actions.toggle(named("mcp/a")[0]);
    await actions.hydrate("mcp/b,mcp/a");
    expect(actions.serialize()).toBe("mcp/b,mcp/a");
    expect(asked).toEqual(["mcp/b"]);

    // With nothing to read it is there at once.
    void actions.hydrate("mcp/a");
    expect(actions.serialize()).toBe("mcp/a");
    expect(asked).toHaveLength(1);
  });

  it("is the one that was asked for last, however long another takes", async () => {
    const answer = new Map<string, () => void>();
    const { actions } = createCompareStore(
      (param) =>
        new Promise((done) => answer.set(param, () => done(named(param)))),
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
