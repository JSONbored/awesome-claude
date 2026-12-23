/**
 * What a listing card says about a listing in one line of plain text, and the
 * single exception worth a reader's attention.
 *
 * Nearly every listing is a community listing with a public source and both
 * sets of notes, so a badge for each of those on every card repeats itself and
 * says nothing. The card names the category, the source and a maintainer
 * review in plain text, and raises one flag only when something is missing.
 */
import { known } from "@/lib/copy-segmented-lib";
import { parseEntryRef } from "@/lib/entry-identity";
import { isRiskBearingCategory } from "@/lib/quality-dashboard-lib";
import { STACK_LIMIT, stackInstallCommand } from "@/lib/stack-lib";
import type { Entry } from "@/types/registry";

export type ResourceCardFlagId =
  | "blocked"
  | "limited"
  | "archived"
  | "unverified-source"
  | "no-notes"
  | "no-safety-notes"
  | "no-privacy-notes";

export interface ResourceCardFlag {
  id: ResourceCardFlagId;
  label: string;
  /** The longer explanation, for the flag's title. */
  detail: string;
  tone: "warn" | "danger";
}

type FlagEntry = Pick<
  Entry,
  | "category"
  | "trust"
  | "source"
  | "safetyNotes"
  | "safetyNotesList"
  | "privacyNotes"
  | "privacyNotesList"
  | "repoStats"
>;

const CATEGORY_LABEL: Record<string, string> = {
  mcp: "MCP server",
  agents: "Agent",
  skills: "Skill",
  plugins: "Plugin",
  commands: "Command",
  hooks: "Hook",
  rules: "Rule",
  statuslines: "Statusline",
  guides: "Guide",
  tools: "Tool",
  collections: "Collection",
};

const SOURCE_SUMMARY: Record<string, string> = {
  "source-backed": "Source-backed",
  "first-party": "First-party",
  external: "External source",
};

/** The singular name of a category, as a card's summary line writes it. */
export function resourceCardCategoryLabel(category: string): string {
  if (!category) return "";
  if (Object.hasOwn(CATEGORY_LABEL, category)) return CATEGORY_LABEL[category];
  return category.charAt(0).toUpperCase() + category.slice(1);
}

/**
 * What the button of a card copies: the command that sets the entry up, or its config. A guide
 * has neither, and the example of how to use an agent does not install it.
 */
export function cardInstallText(
  entry: Pick<
    Entry,
    "category" | "slug" | "installsByCommand" | "installCommand" | "configSnippet" | "items"
  >,
): string {
  if (entry.installsByCommand) return stackInstallCommand([entry], "claude-code");
  if (entry.category === "collections") {
    const items = (entry.items ?? []).flatMap((ref) => parseEntryRef(ref) ?? []);
    return stackInstallCommand(items.slice(0, STACK_LIMIT), "claude-code");
  }
  return known(entry.installCommand) ?? known(entry.configSnippet) ?? "";
}

/** The project's owner has made its repository read-only. */
export const ARCHIVED_FLAG: ResourceCardFlag = {
  id: "archived",
  label: "Archived",
  detail: "The owner has archived the source repository: nothing is fixed there any more",
  tone: "warn",
};

/**
 * The one flag a card raises, most serious first, or null when nothing is
 * missing. Missing notes count only where a listing can run code or reach an
 * account; a guide or a rule has no safety notes to miss.
 */
export function resourceCardFlag(entry: FlagEntry): ResourceCardFlag | null {
  if (entry.trust === "blocked") {
    return { id: "blocked", label: "Blocked", detail: "Blocked: do not install", tone: "danger" };
  }
  if (entry.trust === "limited") {
    return {
      id: "limited",
      label: "Limited",
      detail: "Limited: read the safety notes before installing",
      tone: "warn",
    };
  }
  if (entry.repoStats?.archived) return ARCHIVED_FLAG;
  if (entry.source === "unverified") {
    return {
      id: "unverified-source",
      label: "Unverified source",
      detail: "No public source has been verified for this listing",
      tone: "warn",
    };
  }
  if (!isRiskBearingCategory(entry.category)) return null;
  const hasSafety = Boolean(entry.safetyNotes || entry.safetyNotesList?.length);
  const hasPrivacy = Boolean(entry.privacyNotes || entry.privacyNotesList?.length);
  if (!hasSafety && !hasPrivacy) {
    return {
      id: "no-notes",
      label: "No safety or privacy notes",
      detail: "This listing has no safety or privacy notes yet: read the source before installing",
      tone: "warn",
    };
  }
  if (!hasSafety) {
    return {
      id: "no-safety-notes",
      label: "No safety notes",
      detail: "This listing has no safety notes yet: read the source before installing",
      tone: "warn",
    };
  }
  if (!hasPrivacy) {
    return {
      id: "no-privacy-notes",
      label: "No privacy notes",
      detail: "This listing has no privacy notes yet: read the source before installing",
      tone: "warn",
    };
  }
  return null;
}

/**
 * The plain-text parts of a card's summary line, in reading order. The category
 * is left out where the page already names it, and an unverified source is left
 * to the flag.
 */
export function resourceCardSummaryParts(
  entry: Pick<Entry, "category" | "trust" | "source">,
  options: { showCategory?: boolean } = {},
): string[] {
  const parts: string[] = [];
  if (options.showCategory !== false) {
    const category = resourceCardCategoryLabel(entry.category);
    if (category) parts.push(category);
  }
  if (entry.trust === "trusted") parts.push("Maintainer-reviewed");
  if (Object.hasOwn(SOURCE_SUMMARY, entry.source)) parts.push(SOURCE_SUMMARY[entry.source]);
  return parts;
}
