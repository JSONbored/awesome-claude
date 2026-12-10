import { describe, expect, it } from "vitest";

import { jobSourceLabel } from "@/lib/jobs";

type SourceInput = Parameters<typeof jobSourceLabel>[0];
const label = (source: string, sourceKind: string) =>
  jobSourceLabel({ source, sourceKind } as unknown as SourceInput);

describe("jobSourceLabel", () => {
  it("labels curated jobs first, regardless of sourceKind", () => {
    // `source === "curated"` is checked before sourceKind, so an editorially
    // curated listing keeps its label even if it also has an ATS source kind.
    expect(label("curated", "official_ats")).toBe("Editorially curated");
    expect(label("curated", "employer_careers")).toBe("Editorially curated");
  });

  it("labels roles imported from an employer's job board by their origin", () => {
    const imported = (curationNote: string) =>
      jobSourceLabel({
        source: "curated",
        sourceKind: "official_ats",
        curationNote,
      } as unknown as SourceInput);
    expect(
      imported("imported:ashby:acme:123 — from Acme's Ashby job board"),
    ).toBe("Employer job board");
    expect(imported("Reviewed: imported:ashby mentioned later")).toBe(
      "Editorially curated",
    );
  });

  it("distinguishes ATS and employer-careers source kinds for non-curated jobs", () => {
    expect(label("submitted", "official_ats")).toBe("Official ATS page");
    expect(label("submitted", "employer_careers")).toBe(
      "Employer careers page",
    );
  });

  it("falls back to 'Employer submitted' for any other source kind", () => {
    expect(label("submitted", "other")).toBe("Employer submitted");
    expect(label("submitted", "")).toBe("Employer submitted");
  });
});
