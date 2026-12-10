import { describe, expect, it } from "vitest";

import {
  cardLabels,
  companyCounts,
  familyCounts,
  jobFamilies,
  latestVerifiedAt,
  matchesFamily,
  splitByFreshness,
} from "@/lib/jobs-board-lib";

describe("role families", () => {
  it("places a role in every family its title names", () => {
    expect(jobFamilies("Engineering Manager, Agent Orchestration")).toEqual([
      "agents",
      "leadership",
    ]);
    expect(jobFamilies("Forward Deployed Engineer")).toEqual([
      "forward-deployed",
    ]);
    expect(jobFamilies("Security Software Engineer, Claude Code")).toEqual([
      "mcp",
    ]);
    expect(jobFamilies("Developer Relations Engineer")).toEqual(["devrel"]);
    expect(jobFamilies("Office Manager")).toEqual(["leadership"]);
  });

  it("counts only families present on the board and filters by id", () => {
    const jobs = [
      { title: "Software Engineer, Agents" },
      { title: "Applied AI Engineer" },
    ];
    expect(familyCounts(jobs)).toEqual([
      { id: "agents", label: "Agents", count: 1 },
      { id: "applied-ai", label: "Applied AI", count: 1 },
    ]);
    expect(matchesFamily(jobs[0], "agents")).toBe(true);
    expect(matchesFamily(jobs[1], "agents")).toBe(false);
    expect(matchesFamily(jobs[1], "all")).toBe(true);
    expect(matchesFamily(jobs[1], "unknown-family")).toBe(true);
  });
});

describe("board helpers", () => {
  it("ranks hiring companies by open roles, then name", () => {
    expect(
      companyCounts([
        { company: "Beta" },
        { company: "Acme" },
        { company: "Beta" },
        { company: "" },
      ]),
    ).toEqual([
      { company: "Beta", count: 2 },
      { company: "Acme", count: 1 },
    ]);
  });

  it("splits roles posted in the last week from older ones", () => {
    const now = Date.parse("2026-12-10T00:00:00Z");
    const { fresh, earlier } = splitByFreshness(
      [
        { postedAt: "2026-12-08" },
        { postedAt: "2026-10-01" },
        { postedAt: "" },
      ],
      now,
    );
    expect(fresh).toEqual([{ postedAt: "2026-12-08" }]);
    expect(earlier).toHaveLength(2);
  });

  it("finds the newest verification and drops labels the card already shows", () => {
    expect(
      latestVerifiedAt([
        { lastVerifiedAt: "2026-12-09T10:00:00Z" },
        { lastVerifiedAt: "bad" },
        {},
      ]),
    ).toBe("2026-12-09T10:00:00.000Z");
    expect(latestVerifiedAt([])).toBe("");
    expect(
      cardLabels(["Remote", "From employer job board", "Compensation listed"]),
    ).toEqual(["From employer job board"]);
  });
});
