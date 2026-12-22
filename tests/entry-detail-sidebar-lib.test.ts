import { describe, expect, it } from "vitest";

import {
  buildEntryTocItems,
  entryQuickLinks,
  entryReadinessRows,
} from "../apps/web/src/lib/entry-detail-sidebar-lib";
import type { Entry } from "../apps/web/src/types/registry";

function sampleEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    category: "skills",
    slug: "sample",
    title: "Sample",
    description: "Sample entry",
    author: "Author",
    tags: [],
    platforms: [],
    trust: "review",
    source: "source-backed",
    dateAdded: "2026-01-01",
    ...overrides,
  } as Entry;
}

describe("entry-detail-sidebar-lib", () => {
  it("builds readiness rows from entry trust signals", () => {
    const rows = entryReadinessRows(
      sampleEntry({
        trust: "trusted",
        safetyNotes: "Keep secrets local.",
        reviewed: true,
      }),
    );
    expect(rows.find((row) => row.label === "Trust")?.ok).toBe(true);
    expect(rows.find((row) => row.label === "Safety notes")?.value).toBe(
      "Present",
    );
    expect(rows.find((row) => row.label === "Reviewed")?.ok).toBe(true);
  });

  it("marks unverified and missing safety signals as not ready", () => {
    const rows = entryReadinessRows(
      sampleEntry({
        trust: "review",
        source: "unverified",
        safetyNotes: undefined,
        reviewed: false,
      }),
    );
    expect(rows).toEqual([
      {
        id: "trust",
        label: "Trust",
        value: "Community",
        ok: false,
        scrollTargetId: "citation-facts",
      },
      {
        id: "source",
        label: "Source",
        value: "unverified",
        ok: false,
        scrollTargetId: "citations",
      },
      {
        id: "safety",
        label: "Safety notes",
        value: "Missing",
        ok: false,
        scrollTargetId: "safety",
      },
      {
        id: "privacy",
        label: "Privacy notes",
        value: "Missing",
        ok: false,
        scrollTargetId: "privacy",
      },
    ]);
  });

  it("builds quick links for docs and source URLs", () => {
    const links = entryQuickLinks(
      sampleEntry({
        docsUrl: "https://example.com/docs",
        sourceUrl: "https://github.com/org/repo",
      }),
    );
    expect(links.map((link) => link.id)).toEqual([
      "docs",
      "source",
      "registry-json",
    ]);
    expect(links[0]).toMatchObject({
      href: "https://example.com/docs",
      external: true,
    });
  });

  it("always includes registry JSON link when optional URLs are absent", () => {
    const links = entryQuickLinks(sampleEntry());
    expect(links).toEqual([
      {
        id: "registry-json",
        label: "Registry JSON · LLM text",
        to: "/browse",
      },
    ]);
  });

  it("orders dossier TOC items with optional risk and schema sections", () => {
    const items = buildEntryTocItems({
      risk: "high",
      hasSafetyNotes: true,
      hasPrivacyNotes: false,
      hasPrerequisites: false,
      hasSchema: true,
      hasAlternatives: false,
      hasRelated: true,
      hasGuides: false,
    });
    expect(items[0]).toEqual({ id: "risk-callout", label: "Install risk" });
    expect(items.some((item) => item.id === "schema")).toBe(true);
    expect(items.at(-1)).toEqual({ id: "signals", label: "Signals" });
    // The collapsed decision aids take one TOC entry, never one per panel.
    const ids = items.map((item) => item.id);
    expect(ids.filter((id) => id === "analysis")).toHaveLength(1);
    expect(ids).not.toContain("decision-playbook");
    expect(ids.indexOf("about")).toBeLessThan(ids.indexOf("citation-facts"));
  });

  it("lists the tools of a server right after what it is", () => {
    const ids = buildEntryTocItems({
      risk: "low",
      hasTools: true,
      hasSafetyNotes: true,
      hasPrivacyNotes: false,
      hasPrerequisites: false,
      hasSchema: false,
      hasAlternatives: false,
      hasRelated: false,
      hasGuides: false,
    }).map((item) => item.id);
    expect(ids.slice(0, 3)).toEqual(["about", "tools", "safety"]);
  });

  it("lists the FAQ after the notes and before the citation facts", () => {
    const ids = buildEntryTocItems({
      risk: "low",
      hasSafetyNotes: false,
      hasPrivacyNotes: false,
      hasPrerequisites: true,
      hasSchema: false,
      hasFaq: true,
      hasAlternatives: false,
      hasRelated: false,
      hasGuides: false,
    }).map((item) => item.id);
    expect(ids.slice(0, 4)).toEqual([
      "about",
      "prerequisites",
      "faq",
      "citation-facts",
    ]);
  });

  it("leaves a review verdict to the command center banner", () => {
    const items = buildEntryTocItems({
      risk: "review",
      hasSafetyNotes: true,
      hasPrivacyNotes: true,
      hasPrerequisites: false,
      hasSchema: false,
      hasAlternatives: false,
      hasRelated: false,
      hasGuides: false,
    });
    expect(items.map((item) => item.id)).not.toContain("risk-callout");
    expect(items[0]).toEqual({ id: "about", label: "About this resource" });
  });

  it("omits install risk for low-risk entries and includes optional sections", () => {
    const items = buildEntryTocItems({
      risk: "low",
      hasSafetyNotes: false,
      hasPrivacyNotes: true,
      hasPrerequisites: true,
      hasSchema: false,
      hasAlternatives: true,
      hasRelated: false,
      hasGuides: true,
    });
    expect(items.map((item) => item.id)).toEqual([
      "about",
      "privacy",
      "prerequisites",
      "citation-facts",
      "citations",
      "compare",
      "guides",
      "badge",
      "analysis",
      "signals",
    ]);
  });
});
