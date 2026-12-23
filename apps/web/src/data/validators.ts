import { ENTRIES } from "@/data/entries";
import { entryMatchesTrustSignal } from "@/data/search";
import { generatedAt } from "@/generated/atlas-registry.meta.json";
import type { Category, Entry } from "@/types/registry";

export type Expertise =
  "MCP" | "Hooks" | "Skills" | "Commands" | "Statuslines" | "Security" | "Privacy" | "Rules";

const RISK_CATEGORIES = new Set<Category>([
  "mcp",
  "hooks",
  "skills",
  "plugins",
  "commands",
  "statuslines",
]);

const COVERAGE_DEFS: Array<{
  id: Expertise;
  label: string;
  description: string;
  matches: (entry: Entry) => boolean;
}> = [
  {
    id: "MCP",
    label: "MCP",
    description: "MCP servers and auth-bearing tool bridges.",
    matches: (entry) => entry.category === "mcp",
  },
  {
    id: "Hooks",
    label: "Hooks",
    description: "Lifecycle hooks that can run local commands.",
    matches: (entry) => entry.category === "hooks",
  },
  {
    id: "Skills",
    label: "Skills",
    description: "Claude Skills and capability packs.",
    matches: (entry) => entry.category === "skills",
  },
  {
    id: "Commands",
    label: "Commands",
    description: "Slash commands and command packs.",
    matches: (entry) => entry.category === "commands",
  },
  {
    id: "Statuslines",
    label: "Statuslines",
    description: "Shell/UI statusline integrations.",
    matches: (entry) => entry.category === "statuslines",
  },
  {
    id: "Rules",
    label: "Rules",
    description: "CLAUDE.md, AGENTS.md, editor rules, and configs.",
    matches: (entry) => entry.category === "rules",
  },
  {
    id: "Security",
    label: "Security",
    description: "Entries needing runtime, install, file, or credential scrutiny.",
    matches: (entry) =>
      RISK_CATEGORIES.has(entry.category) ||
      Boolean(entry.installCommand || entry.downloadUrl || entry.configSnippet),
  },
  {
    id: "Privacy",
    label: "Privacy",
    description:
      "Entries that should disclose data flow, credentials, logs, or third-party requests.",
    matches: (entry) =>
      RISK_CATEGORIES.has(entry.category) ||
      entry.tags.some((tag) => /auth|api|data|privacy/i.test(tag)),
  },
];

function needsAttention(entry: Entry) {
  if (entry.source === "unverified") return true;
  if (!entry.reviewed) return true;
  if (RISK_CATEGORIES.has(entry.category) && !entry.safetyNotes && !entry.safetyNotesList?.length)
    return true;
  if (
    (entry.category === "mcp" || entry.category === "skills") &&
    !entry.privacyNotes &&
    !entry.privacyNotesList?.length
  )
    return true;
  return false;
}

const isSourceBacked = (entry: Entry) => entryMatchesTrustSignal(entry, "source-backed");
const hasSafetyNotes = (entry: Entry) =>
  Boolean(entry.safetyNotes || entry.safetyNotesList?.length);
const hasPrivacyNotes = (entry: Entry) =>
  Boolean(entry.privacyNotes || entry.privacyNotesList?.length);
const count = (entries: Entry[], matches: (entry: Entry) => unknown) =>
  entries.filter(matches).length;

/** What a row of the page shows of an entry. */
const row = ({ category, slug, title, trust, source }: Entry) => ({
  category,
  slug,
  title,
  trust,
  source,
});

/** What the page on the coverage of reviews shows. */
export function reviewCoverage() {
  return {
    updatedOn: generatedAt.slice(0, 10),
    total: ENTRIES.length,
    reviewed: count(ENTRIES, (entry) => entry.reviewed),
    sourceBacked: count(ENTRIES, isSourceBacked),
    needsAttention: count(ENTRIES, needsAttention),
    areas: COVERAGE_DEFS.map(({ matches, ...area }) => {
      const entries = ENTRIES.filter(matches);
      return {
        ...area,
        entries: entries.length,
        reviewed: count(entries, (entry) => entry.reviewed),
        sourceBacked: count(entries, isSourceBacked),
        withSafetyNotes: count(entries, hasSafetyNotes),
        withPrivacyNotes: count(entries, hasPrivacyNotes),
        needsAttention: entries.filter(needsAttention).slice(0, 5).map(row),
      };
    }),
    recent: ENTRIES.filter((entry) => entry.reviewed && entry.reviewedAt)
      .sort((left, right) => String(right.reviewedAt).localeCompare(String(left.reviewedAt)))
      .slice(0, 8)
      .map((entry) => ({ ...row(entry), reviewedAt: entry.reviewedAt?.slice(0, 10) })),
  };
}

export type ReviewCoverage = ReturnType<typeof reviewCoverage>;
