import { afterEach, describe, expect, it } from "vitest";

import { readNamedEntries } from "@/lib/directory-navigation";
import { entryNames, entryRef } from "@/lib/entry-identity";

const realFetch = globalThis.fetch;
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("the entries that an address names", () => {
  it("are read each from its own file, once", async () => {
    const asked: string[] = [];
    globalThis.fetch = (async (path: string) => {
      asked.push(path);
      const slug = path.split("/").at(-1)?.replace(".json", "");
      if (slug === "gone") return answer("not here", 404);
      if (slug === "busy") return answer("try later", 503);
      if (slug === "cut") throw new TypeError("network error");
      return answer({
        entry: { category: "mcp", slug, title: slug, description: "" },
      });
    }) as typeof fetch;

    const names = entryNames(
      " mcp/a,mcp/gone,mcp/busy,,mcp/a,mcp/cut,x,../y/z",
    );
    const { entries, failed } = await readNamedEntries(names);
    expect(entries.map(entryRef)).toEqual(["mcp/a"]);
    // One that is not in the directory is no failure.
    expect(failed).toEqual(["mcp/busy", "mcp/cut"]);
    expect(asked).toEqual(
      ["a", "gone", "busy", "cut"].map(
        (slug) => `/data/entries/mcp/${slug}.json`,
      ),
    );
  });

  it("are at most 24, however long the address is", () => {
    const long = Array.from({ length: 60 }, (_, i) => `mcp/${i}`).join();
    expect(entryNames(long)).toHaveLength(24);
  });
});
