// Pure builder for the "Frequently asked" block on an entry page. Each answer
// restates something the page already shows: the description, the listed
// install or usage command, the author, and the Use Cases, Features and
// Troubleshooting sections of the write-up. head() hands the same pairs to
// faqPageJsonLd, so the FAQPage markup can never claim more than the visible
// <dl> says (the contract the category hubs follow, #5594).

import type { FaqPair } from "@/lib/faq-page-jsonld-lib";
import type { Entry } from "@/types/registry";

export type EntryFaqSource = Pick<
  Entry,
  | "category"
  | "title"
  | "description"
  | "author"
  | "installCommand"
  | "estimatedSetupTime"
  | "sections"
>;

/**
 * One question and answer. When the answer ends with a command, `command`
 * repeats that suffix so the page can set it in monospace without changing the
 * text the JSON-LD carries.
 */
export type EntryFaqPair = FaqPair & { command?: string };

const MAX_ANSWER_CHARS = 320;
const MAX_LIST_ITEMS = 4;
const MAX_TROUBLESHOOTING = 3;
const MAX_PROBLEM_CHARS = 120;

// Categories whose installCommand is the whole install. Hooks and statuslines
// list a scaffold (mkdir/touch) or a script, which a one-line "install it
// with" answer would understate; commands list their slash usage instead.
const INSTALL_CATEGORIES = new Set<string>(["mcp", "skills"]);

/** Markdown to the plain text a reader sees, keeping code spans verbatim. */
export function faqPlainText(markdown: string): string {
  const spans: string[] = [];
  return (
    String(markdown || "")
      .replace(/```[\s\S]*?```/g, " ")
      // Park code spans first so the emphasis rules below cannot eat the
      // underscores in identifiers such as read_file.
      .replace(/`([^`\n]+)`/g, (_match, code: string) => `\uE000${spans.push(code) - 1}\uE000`)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<\/?[A-Za-z][^>]*>/g, " ")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/(^|\W)__([^_]+)__(?=\W|$)/g, "$1$2")
      .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?![*\w])/g, "$1$2")
      .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, "$1$2")
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, "")
      .replace(/^[ \t]*>[ \t]?/gm, "")
      .replace(/\uE000(\d+)\uE000/g, (_match, index: string) => spans[Number(index)] ?? "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * Whole sentences up to the cap, so an answer stays a prefix of the visible
 * text. A single sentence over the cap is cut at a word and marked.
 */
export function clipAnswer(text: string, max = MAX_ANSWER_CHARS): string {
  if (text.length <= max) return text;
  let out = "";
  for (const sentence of text.replace(/([.!?])\s+/g, "$1\uE001").split("\uE001")) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  if (out) return out;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

const LIST_ITEM = /^ ?(?:[-*+]|\d+[.)])\s+(\S.*)$/;
const NESTED_LIST_ITEM = /^\s+(?:[-*+]|\d+[.)])\s/;

/** Top-level list items of a block, with wrapped continuation lines folded in. */
export function faqListItems(markdown: string): string[] {
  const items: string[][] = [];
  let open: string[] | undefined;
  let fenced = false;
  for (const line of String(markdown || "").split("\n")) {
    if (line.trim().startsWith("```")) {
      fenced = !fenced;
      open = undefined;
      continue;
    }
    if (fenced) continue;
    const start = LIST_ITEM.exec(line);
    if (start) {
      open = [start[1]];
      items.push(open);
    } else if (open && /^\s{2,}\S/.test(line) && !NESTED_LIST_ITEM.test(line)) {
      open.push(line.trim());
    } else {
      open = undefined;
    }
  }
  return items.map((parts) => faqPlainText(parts.join(" "))).filter(Boolean);
}

/** "Lead a; b; c." with as many leading items as fit the answer cap. */
function listAnswer(lead: string, items: readonly string[]): string | undefined {
  const picked: string[] = [];
  for (const item of items.slice(0, MAX_LIST_ITEMS)) {
    const clean = item.replace(/[\s.;:,]+$/, "");
    if (!clean) continue;
    if (picked.length && `${lead} ${[...picked, clean].join("; ")}.`.length > MAX_ANSWER_CHARS) {
      break;
    }
    picked.push(clean);
  }
  return picked.length ? clipAnswer(`${lead} ${picked.join("; ")}.`) : undefined;
}

const ISSUE_LINE = /^\s*\*\*(?:Issue|Problem|Symptoms?):?\*\*:?\s*(\S.*)$/i;
const FIX_LINE = /^\s*\*\*(?:Fix|Solution|Resolution):?\*\*:?\s*(\S.*)$/i;
const SUBHEADING = /^ {0,3}###\s+(.+?)(?:\s+#+)?\s*$/;

/**
 * Problem/fix pairs from a Troubleshooting section, in the two shapes the
 * content uses: "### Problem" subsections with prose under them, and an
 * "**Issue:**" line followed by a "**Fix:**" or "**Solution:**" paragraph.
 */
export function troubleshootingPairs(markdown: string): Array<{ problem: string; fix: string }> {
  const pairs: Array<{ problem: string; fix: string }> = [];
  let heading: { title: string; body: string[] } | undefined;
  let issue: string | undefined;
  // A fix paragraph can wrap onto the lines after its **Fix:** line.
  let fix: { problem: string; lines: string[] } | undefined;
  let fenced = false;
  const closeFix = () => {
    if (fix) {
      pairs.push({ problem: faqPlainText(fix.problem), fix: faqPlainText(fix.lines.join("\n")) });
    }
    fix = undefined;
  };
  const closeHeading = () => {
    if (heading) {
      pairs.push({
        problem: faqPlainText(heading.title),
        fix: faqPlainText(heading.body.join("\n")),
      });
    }
    heading = undefined;
  };
  for (const line of String(markdown || "").split("\n")) {
    if (line.trim().startsWith("```")) {
      closeFix();
      fenced = !fenced;
    }
    if (!fenced) {
      const subheading = SUBHEADING.exec(line);
      if (subheading) {
        closeFix();
        closeHeading();
        heading = { title: subheading[1], body: [] };
        issue = undefined;
        continue;
      }
      const issueLine = ISSUE_LINE.exec(line);
      if (issueLine) {
        closeFix();
        issue = issueLine[1];
        continue;
      }
      const fixLine = FIX_LINE.exec(line);
      if (fixLine && issue) {
        closeFix();
        fix = { problem: issue, lines: [fixLine[1]] };
        issue = undefined;
        continue;
      }
      if (fix) {
        if (line.trim()) fix.lines.push(line);
        else closeFix();
        continue;
      }
    }
    heading?.body.push(line);
  }
  closeFix();
  closeHeading();
  return pairs.filter((pair) => pair.problem && pair.fix);
}

function sectionMarkdown(entry: EntryFaqSource, title: string): string {
  const wanted = title.toLowerCase();
  return (
    entry.sections?.find((section) => section.title.trim().toLowerCase() === wanted)?.markdown ?? ""
  );
}

/** The title without a trailing " - Agents" style suffix, for natural questions. */
export function faqSubject(title: string): string {
  return title.replace(/\s+[-–—]\s+[^-–—]+$/, "").trim() || title.trim();
}

function commandPair(entry: EntryFaqSource, subject: string): EntryFaqPair | undefined {
  // Fold shell line continuations; a command that still spans lines is a
  // script, which a one-sentence answer would misquote.
  const command = (entry.installCommand ?? "").replace(/\s*\\\r?\n\s*/g, " ").trim();
  if (!command || command.includes("\n")) return undefined;
  if (entry.category === "commands") {
    return { q: `How do I run ${subject}?`, a: `Invoke it with: ${command}`, command };
  }
  if (!INSTALL_CATEGORIES.has(entry.category)) return undefined;
  const setup = entry.estimatedSetupTime?.trim();
  return {
    q: `How do I install ${subject}?`,
    a: `${setup ? `Estimated setup time is ${setup}. ` : ""}Install it with: ${command}`,
    command,
  };
}

/**
 * FAQ pairs for one entry, in display order. A question appears only when the
 * page shows its answer, so a thin entry gets a short FAQ and an empty one none.
 */
export function buildEntryFaq(entry: EntryFaqSource): EntryFaqPair[] {
  const subject = faqSubject(entry.title);
  const pairs: Array<EntryFaqPair | undefined> = [];

  const description = clipAnswer(faqPlainText(entry.description ?? ""));
  if (description) {
    const guideLike = entry.category === "guides" || entry.category === "collections";
    pairs.push({
      q: guideLike ? `What does ${subject} cover?` : `What is ${subject}?`,
      a: description,
    });
  }

  pairs.push(commandPair(entry, subject));

  const useCases = listAnswer(
    "Use cases include:",
    faqListItems(sectionMarkdown(entry, "Use Cases")),
  );
  if (useCases) pairs.push({ q: `What can I use ${subject} for?`, a: useCases });

  const features = listAnswer(
    "Features include:",
    faqListItems(sectionMarkdown(entry, "Features")),
  );
  if (features) pairs.push({ q: `What are the main features of ${subject}?`, a: features });

  const author = entry.author?.trim().replace(/\.+$/, "");
  if (author) {
    pairs.push({
      q: `Who is the author of ${subject}?`,
      a: `The author of ${subject} is ${author}.`,
    });
  }

  let troubleshooting = 0;
  for (const { problem, fix } of troubleshootingPairs(sectionMarkdown(entry, "Troubleshooting"))) {
    if (troubleshooting >= MAX_TROUBLESHOOTING) break;
    if (problem.length > MAX_PROBLEM_CHARS) continue;
    // A heading that quotes its error message is quoted once, not twice.
    const bare = problem
      .replace(/[\s.:;!]+$/, "")
      .replace(/^["“'‘](.+)["”'’]$/, "$1")
      .replace(/[\s.:;!]+$/, "");
    const q = bare.endsWith("?") ? bare : `How do I fix “${bare}”?`;
    if (pairs.some((pair) => pair?.q === q)) continue;
    pairs.push({ q, a: clipAnswer(fix) });
    troubleshooting += 1;
  }

  const seen = new Set<string>();
  return pairs.filter((pair): pair is EntryFaqPair => {
    if (!pair?.q || !pair.a || seen.has(pair.q)) return false;
    seen.add(pair.q);
    return true;
  });
}
