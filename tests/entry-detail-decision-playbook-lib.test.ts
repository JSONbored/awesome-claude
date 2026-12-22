import { describe, expect, it } from "vitest";
import type { Entry } from "@/types/registry";
import {
  entryDecisionCompareContext,
  entryDecisionTrustScore,
  entryDetailDecisionPlaybookActions,
  entryDetailDecisionPlaybookState,
} from "@/lib/entry-detail-decision-playbook-lib";
import { ENTRY_DETAIL_COMPARE_MAX } from "@/lib/entry-detail-compare-ui-lib";

function entry(overrides: Partial<Entry> = {}): Entry {
  return {
    category: "tools",
    slug: "fixture",
    title: "Fixture",
    description: "Fixture description",
    author: "Author",
    tags: [],
    platforms: ["claude-code"],
    installType: "manual",
    trust: "review",
    source: "unverified",
    dateAdded: "2026-01-01",
    ...overrides,
  } as Entry;
}

describe("entry detail decision playbook lib", () => {
  it("scores richer trust metadata above sparse entries", () => {
    const rich = entry({
      trust: "trusted",
      reviewed: true,
      source: "source-backed",
      safetyNotes: "Safety",
      privacyNotes: "Privacy",
      packageVerified: true,
      downloadSha256: "abc123",
      claimed: true,
    });
    const sparse = entry({ slug: "sparse", trust: "limited" });
    expect(entryDecisionTrustScore(rich)).toBeGreaterThan(
      entryDecisionTrustScore(sparse),
    );
  });

  it("builds compare context without baseline when tray has only current entry", () => {
    const current = entry();
    const context = entryDecisionCompareContext(current, [current]);
    expect(context.inCompareTray).toBe(true);
    expect(context.baselineTitle).toBeNull();
    expect(context.scoreDelta).toBeNull();
  });

  it("selects strongest peer as baseline and computes diverging labels", () => {
    const current = entry({
      trust: "review",
      reviewed: false,
      source: "unverified",
    });
    const strong = entry({
      slug: "strong",
      title: "Strong",
      trust: "trusted",
      reviewed: true,
      source: "source-backed",
      claimed: true,
      safetyNotes: "yes",
      privacyNotes: "yes",
      packageVerified: true,
    });
    const weak = entry({ slug: "weak", title: "Weak", trust: "limited" });
    const context = entryDecisionCompareContext(current, [
      current,
      weak,
      strong,
    ]);
    expect(context.baselineTitle).toBe("Strong");
    expect(context.divergingSignals.length).toBeGreaterThan(0);
  });

  it("creates escalation callout for blocked entries", () => {
    const blocked = entry({ trust: "blocked", source: "unverified" });
    const state = entryDetailDecisionPlaybookState(blocked, []);
    expect(state.showEscalationCallout).toBe(true);
    expect(state.escalationText).toContain("Blocked trust");
  });

  it("creates escalation callout when required checks are missing", () => {
    const candidate = entry({
      trust: "review",
      source: "unverified",
      safetyNotes: undefined,
      privacyNotes: undefined,
    });
    const state = entryDetailDecisionPlaybookState(candidate, []);
    expect(state.showEscalationCallout).toBe(true);
    expect(state.escalationText).toContain("Required checks");
  });

  it("clears escalation for trusted entries with required checks complete", () => {
    const trusted = entry({
      trust: "trusted",
      source: "source-backed",
      sourceUrl: "https://example.com/repo",
      safetyNotes: "Do this",
      privacyNotes: "No telemetry",
    });
    const state = entryDetailDecisionPlaybookState(trusted, []);
    expect(state.showEscalationCallout).toBe(false);
    expect(state.escalationText).toBeNull();
  });

  it("builds all checklist sections", () => {
    const state = entryDetailDecisionPlaybookState(entry(), []);
    expect(state.sections.map((section) => section.id)).toEqual([
      "source",
      "safety",
      "package",
      "compare",
    ]);
  });

  it("marks positive detail text when reviewed, install payload, and package signals are present", () => {
    const richEntry = entry({
      reviewed: true,
      installCommand: "npm install fixture",
      packageVerified: true,
      downloadSha256: "abc123",
    });
    expect(entryDecisionTrustScore(richEntry)).toBeGreaterThan(
      entryDecisionTrustScore(entry()),
    );

    const state = entryDetailDecisionPlaybookState(richEntry, []);
    const source = state.sections.find((section) => section.id === "source");
    const reviewed = source?.items.find((item) => item.id === "reviewed");
    expect(reviewed).toMatchObject({
      done: true,
      detail: "Registry metadata indicates a reviewed listing.",
    });

    const pkg = state.sections.find((section) => section.id === "package");
    expect(pkg?.items.find((item) => item.id === "installable")).toMatchObject({
      done: true,
      detail: "Install or copy payload is available for review.",
    });
    expect(
      pkg?.items.find((item) => item.id === "package-verified"),
    ).toMatchObject({ done: true, detail: "Package marked verified." });
    expect(pkg?.items.find((item) => item.id === "sha256")).toMatchObject({
      detail: "SHA-256 hash is present.",
    });
  });

  it("distinguishes an explicit packageVerified: false from an absent flag", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ packageVerified: false }),
      [],
    );
    const pkg = state.sections.find((section) => section.id === "package");
    expect(
      pkg?.items.find((item) => item.id === "package-verified"),
    ).toMatchObject({
      done: false,
      detail: "Package explicitly marked unverified.",
    });
  });

  it("marks source checklist critical when source link and provenance are missing", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ source: "unverified" }),
      [],
    );
    const source = state.sections.find((section) => section.id === "source");
    expect(source?.tone).toBe("critical");
  });

  it("marks safety checklist complete when required checks pass", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({
        trust: "limited",
        source: "source-backed",
        sourceUrl: "https://example.com/repo",
        safetyNotes: "ok",
        privacyNotes: "ok",
      }),
      [],
    );
    const safety = state.sections.find((section) => section.id === "safety");
    expect(safety?.tone).toBe("complete");
  });

  it("marks compare checklist complete when baseline and divergence are available", () => {
    const current = entry({
      source: "source-backed",
      sourceUrl: "https://example.com/cur",
    });
    const baseline = entry({
      slug: "peer",
      title: "Peer",
      trust: "trusted",
      reviewed: true,
      source: "source-backed",
      sourceUrl: "https://example.com/peer",
      safetyNotes: "yes",
      privacyNotes: "yes",
      packageVerified: true,
      claimed: true,
    });
    const state = entryDetailDecisionPlaybookState(current, [
      current,
      baseline,
    ]);
    const compare = state.sections.find((section) => section.id === "compare");
    expect(compare?.tone).toBe("complete");
  });

  it("produces compare summary with selected count and score", () => {
    const current = entry();
    const peer = entry({
      slug: "peer",
      title: "Peer",
      trust: "trusted",
      source: "source-backed",
    });
    const state = entryDetailDecisionPlaybookState(current, [current, peer]);
    expect(state.compare.selectedCount).toBe(2);
    expect(typeof state.compare.currentScore).toBe("number");
  });

  it("uses blocked heading for blocked trust", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ trust: "blocked" }),
      [],
    );
    expect(state.heading).toContain("Do not install");
  });

  it("uses limited heading for limited trust", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ trust: "limited" }),
      [],
    );
    expect(state.heading).toContain("Evaluate carefully");
  });

  it("uses review heading for review trust", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ trust: "review" }),
      [],
    );
    expect(state.heading).toContain("Review trust signals");
  });

  it("uses trusted heading for trusted trust", () => {
    const state = entryDetailDecisionPlaybookState(
      entry({ trust: "trusted" }),
      [],
    );
    expect(state.heading).toContain("Ready to evaluate");
  });

  it("returns add-to-compare as primary when tray is empty", () => {
    const actions = entryDetailDecisionPlaybookActions(
      entryDecisionCompareContext(entry(), []),
      "",
      false,
    );
    expect(actions[0]).toMatchObject({
      id: "compare-toggle",
      label: "Add to compare",
      primary: true,
    });
  });

  it("marks the remove-from-compare toggle primary when already in a single-entry tray", () => {
    const current = entry();
    const actions = entryDetailDecisionPlaybookActions(
      entryDecisionCompareContext(current, [current]),
      "tools/fixture",
      false,
    );
    expect(
      actions.find((action) => action.id === "compare-toggle"),
    ).toMatchObject({ primary: true });
  });

  it("blocks add-to-compare when the tray is full", () => {
    const fullTray = Array.from(
      { length: ENTRY_DETAIL_COMPARE_MAX },
      (_, index) => entry({ slug: `peer-${index}` }),
    );
    const actions = entryDetailDecisionPlaybookActions(
      entryDecisionCompareContext(entry(), fullTray),
      "tools/peer-0,tools/peer-1,tools/peer-2,tools/peer-3",
      false,
    );
    expect(
      actions.find((action) => action.id === "compare-toggle"),
    ).toMatchObject({
      disabled: true,
      hint: expect.stringContaining("Compare is full"),
    });
  });

  it("surfaces tray and full compare actions when multiple entries are selected", () => {
    const current = entry();
    const peer = entry({ slug: "peer", title: "Peer" });
    const compare = entryDecisionCompareContext(current, [current, peer]);
    const actions = entryDetailDecisionPlaybookActions(
      compare,
      "tools/fixture,tools/peer",
      false,
    );
    expect(actions.map((action) => action.id)).toEqual([
      "open-compare-tray",
      "open-full-compare",
      "compare-toggle",
    ]);
    expect(actions[0]).toMatchObject({ primary: true });
  });

  it("prioritizes full compare when trust signals diverge", () => {
    const current = entry({ source: "unverified" });
    const peer = entry({
      slug: "peer",
      title: "Peer",
      trust: "trusted",
      reviewed: true,
      source: "source-backed",
      safetyNotes: "yes",
      privacyNotes: "yes",
      packageVerified: true,
      claimed: true,
    });
    const compare = entryDecisionCompareContext(current, [current, peer]);
    const actions = entryDetailDecisionPlaybookActions(
      compare,
      "tools/fixture,tools/peer",
      false,
    );
    expect(actions[0]).toMatchObject({
      id: "open-full-compare",
      primary: true,
    });
  });

  it("surfaces install review scroll action when escalation is required", () => {
    const blocked = entry({ trust: "blocked", source: "unverified" });
    const actions = entryDetailDecisionPlaybookActions(
      entryDecisionCompareContext(blocked, []),
      "",
      true,
    );
    expect(actions[0]).toMatchObject({
      id: "review-install-trust",
      kind: "scroll",
      primary: true,
    });
  });

  it("asks to open a repository only when the source is one", () => {
    const detail = (links: Partial<Entry>) =>
      entryDetailDecisionPlaybookState(entry(links), [])
        .sections.flatMap((section) => section.items)
        .find((item) => item.id === "source-linked")?.detail;
    const url = "https://example.com/docs";
    expect(detail({ sourceUrl: url, docsUrl: undefined })).toContain(
      "canonical repository",
    );
    expect(detail({ sourceUrl: url, docsUrl: url })).toBe(
      "Open the linked page and check who publishes it.",
    );
    expect(detail({ sourceUrl: undefined })).toContain("No source URL");
  });
});
