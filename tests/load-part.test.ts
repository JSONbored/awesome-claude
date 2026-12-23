import { describe, expect, it } from "vitest";

import { loadPart } from "@/lib/load-part";

describe("a part of the site that is loaded on demand", () => {
  it("is handed on, and a failure is told instead of thrown", async () => {
    let told = 0;
    const tell = () => void (told += 1);
    expect(await loadPart(async () => "part", tell)).toBe("part");
    expect(told).toBe(0);
    const gone = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await loadPart(gone, tell)).toBeUndefined();
    expect(told).toBe(1);
  });
});
