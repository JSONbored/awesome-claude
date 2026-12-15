import { describe, expect, it } from "vitest";

import {
  MAX_MATCHED_ACTIONS,
  commandPreview,
  filterCommandActions,
} from "../apps/web/src/lib/command-bar-actions-lib";

const actions = [
  { id: "a", label: "Browse all resources" },
  { id: "b", label: "Trending this week" },
  { id: "c", label: "Ecosystem & integrations" },
  { id: "d", label: "Registry quality" },
  { id: "e", label: "Best of HeyClaude" },
  { id: "f", label: "Submit a resource" },
];

describe("filterCommandActions", () => {
  it("returns every action unchanged for a blank query", () => {
    expect(filterCommandActions(actions, "")).toBe(actions);
  });

  it("treats a whitespace-only query as blank", () => {
    expect(filterCommandActions(actions, "   ")).toBe(actions);
  });

  it("matches labels case-insensitively", () => {
    expect(filterCommandActions(actions, "TRENDING").map((a) => a.id)).toEqual([
      "b",
    ]);
  });

  it("matches on substrings, not just prefixes", () => {
    expect(filterCommandActions(actions, "quality").map((a) => a.id)).toEqual([
      "d",
    ]);
  });

  it("caps matches at MAX_MATCHED_ACTIONS", () => {
    // "e" appears in every label above, so every action matches.
    const matched = filterCommandActions(actions, "e");
    expect(matched).toHaveLength(MAX_MATCHED_ACTIONS);
    expect(matched.map((a) => a.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterCommandActions(actions, "zzzz")).toEqual([]);
  });
});

describe("commandPreview", () => {
  const agents = Array.from({ length: 8 }, (_, id) => ({
    id,
    category: "agents",
  }));
  const skills = [
    { id: 8, category: "skills" },
    { id: 9, category: "skills" },
  ];
  const matches = [...agents, ...skills];
  it("finds matches beyond the first six and keeps the original ranking", () => {
    const preview = commandPreview(matches, "skills");
    expect(preview.total).toBe(2);
    expect(preview.results).toEqual(skills);
    expect([...preview.counts]).toEqual([
      ["agents", 8],
      ["skills", 2],
    ]);
  });
  it("counts all matches without expanding the preview or substituting a different category", () => {
    expect(commandPreview(matches, "")).toMatchObject({
      total: 10,
      results: agents.slice(0, 6),
    });
    expect(commandPreview(matches, "agents")).toMatchObject({
      total: 8,
      results: agents.slice(0, 6),
    });
    expect(commandPreview(matches, "guides")).toMatchObject({
      total: 0,
      results: [],
    });
    expect(commandPreview([], "")).toMatchObject({ total: 0, results: [] });
  });
});
