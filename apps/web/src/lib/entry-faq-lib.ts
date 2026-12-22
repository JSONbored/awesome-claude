// Pure builder for the "Frequently asked" block on an entry page. Each answer
// restates something the page already shows: the description, the listed
// install command or command syntax, the author, the source repository's
// license, and the Tools, Use Cases, Features and Troubleshooting sections of
// the rendered body. head() hands the same pairs to faqPageJsonLd, so the
// FAQPage markup can never claim more than the visible <dl> says (the contract
// the category hubs follow, #5594).

import { replaceRawTags } from "@/lib/entry-html-tags-lib";
import type { FaqPair } from "@/lib/faq-page-jsonld-lib";
import { classifyTransport } from "@/lib/mcp-stats-lib";
import type { Entry } from "@/types/registry";

export type EntryFaqSource = Pick<
  Entry,
  | "category"
  | "title"
  | "description"
  | "author"
  | "installCommand"
  | "configSnippet"
  | "copySnippet"
  | "commandSyntax"
  | "estimatedSetupTime"
  | "body"
  | "repoStats"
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

// A skill's installCommand is often a dependency the skill teaches (pip install
// pandas). Only these install the skill itself.
const SKILL_INSTALL = /\bskills?\b|\bplugin\s+(?:marketplace\s+add|install)\b|\bapm\s+install\b/i;

/** Markdown to the plain text a reader sees, keeping code spans verbatim. */
export function faqPlainText(markdown: string): string {
  const parked: string[] = [];
  const park = (text: string) => `\uE000${parked.push(text) - 1}\uE000`;
  // A parked tag can hold a parked escape: <script lang=\"ts\">.
  const restore = (text: string): string =>
    text.replace(/\uE000(\d+)\uE000/g, (_match, index: string) =>
      restore(parked[Number(index)] ?? ""),
    );
  const text = String(markdown || "")
    // The marks used below cannot come from the entry.
    .replace(/[\uE000-\uE002]/g, "")
    .replace(/```[\s\S]*?```/g, " ")
    // Park code spans and escaped characters (any ASCII punctuation, as in
    // CommonMark) first, so the rules below cannot eat the underscores in
    // read_file, an escaped \* or an escaped \".
    .replace(/`([^`\n]+)`/g, (_match, code: string) => park(code))
    .replace(/\\([\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e])/g, (_match, char: string) => park(char))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, "$1")
    // A line break reads as a space.
    .replace(/<br\s*\/?>/gi, " ");
  return restore(
    // As on the page: markup goes and its text stays, and any other tag, such
    // as <server-url>, is text.
    replaceRawTags(text, { markup: () => "", text: park })
      // List markers and headings become a separator mark, so list steps
      // still read apart once the lines are joined.
      .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, "\uE002")
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "\uE002")
      .replace(/^[ \t]*>[ \t]?/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/(^|\W)__([^_]+)__(?=\W|$)/g, "$1$2")
      .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?![*\w])/g, "$1$2")
      .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, "$1$2")
      .replace(/\s+/g, " ")
      .replace(/ ?\uE002 ?/g, (_match: string, offset: number, text: string) =>
        offset === 0 ? "" : /[.!?:;,]/.test(text[offset - 1] ?? "") ? " " : "; ",
      )
      .trim(),
  );
}

/**
 * Whole sentences up to the cap, so an answer stays a prefix of the visible
 * text. A single sentence over the cap is cut at a list step or a word and
 * marked.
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
  const step = cut.lastIndexOf("; ");
  if (step > max / 2) return `${cut.slice(0, step)}…`;
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

/**
 * The markdown under the first "## Title" heading of an entry body that is, or
 * matches, `title`, ignoring headings inside code fences. Detail artifacts drop
 * the parsed sections, so the body (which the page renders) is the source.
 */
export function bodySection(body: string, title: string | RegExp): string {
  const wanted = (heading: string) =>
    typeof title === "string" ? heading.toLowerCase() === title.toLowerCase() : title.test(heading);
  const lines: string[] = [];
  let inside = false;
  let fenced = false;
  for (const line of String(body || "").split("\n")) {
    if (line.trim().startsWith("```")) fenced = !fenced;
    if (!fenced) {
      const heading = /^ {0,3}##\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
      if (heading) {
        if (inside) break;
        inside = wanted(heading[1]);
        continue;
      }
    }
    if (inside) lines.push(line);
  }
  return lines.join("\n");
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

// "Tools", "Available Tools", "Tools (40+)". An unknown qualifier can name
// something else ("Required Tools", "Tool Modes"), so it gives no answer.
const TOOLS_TITLE =
  /^(?:(?:mcp|available|key|core|docs|bridge|public|read-only) )*tools?(?: \([^)]*\))?$/i;
const TOOL_SCOPE_TITLE = /^tool (?:scope|surface)$/i;
const TOOL_COLUMN = /^(?:(?:example|representative|available|key) )?tools?(?: family)?$/i;
// A tool's name, or its call: `open_pdf(path)`.
const TOOL_NAME = /^([A-Za-z][\w.-]*)(?:\(.*\))?$/;
// The code spans an item or a cell opens with: `a`, or `a` / `b`.
const LEADING_CODE = /^(?:\*\*)?((?:`[^`]+`(?:\s*(?:[,/&]|and)\s*)?)+)/;

/**
 * Tool names an MCP entry lists, in the shapes the content uses: a table column
 * headed "Tool" or "... Tools", a "### `name`" subsection per tool, or a list
 * whose items open with the name. A list under "Tool Scope" can name filter
 * tags instead, and one under a tool's own subsection names its parameters, so
 * neither counts.
 */
export function faqToolNames(body: string): string[] {
  const listed = bodySection(body, TOOLS_TITLE);
  const names = new Set<string>();
  const add = (text: string | undefined) => {
    for (const [, code] of (text ?? "").matchAll(/`([^`]+)`/g)) {
      const name = TOOL_NAME.exec(code)?.[1];
      if (name) names.add(name);
    }
  };
  let fenced = false;
  let ownSection = false;
  let column: number | undefined;
  for (const line of (listed || bodySection(body, TOOL_SCOPE_TITLE)).split("\n")) {
    if (line.trim().startsWith("```")) fenced = !fenced;
    if (fenced) continue;
    const subheading = /^ {0,3}#{3,6}\s+(.+?)(?:\s+#+)?\s*$/.exec(line)?.[1];
    if (subheading) {
      // "### `get_user`" or "### GetUser" documents one tool, "### Accounts"
      // groups several.
      ownSection = /^(?:[`a-z]|\w+(?:_|[a-z][A-Z])\w*$)/.test(subheading);
      if (/^`[^`]+`$/.test(subheading)) add(subheading);
    }
    if (/^\s*\|/.test(line)) {
      const cells = line.split("|").slice(1);
      if (column === undefined) column = cells.findIndex((cell) => TOOL_COLUMN.test(cell.trim()));
      else if (!ownSection) add(LEADING_CODE.exec((cells[column] ?? "").trim())?.[1]);
      continue;
    }
    column = undefined;
    if (listed && !ownSection) add(LEADING_CODE.exec(LIST_ITEM.exec(line)?.[1] ?? "")?.[1]);
  }
  return [...names];
}

/** "Tools include: a, b, c." with as many leading names as fit the answer cap. */
function toolsAnswer(names: readonly string[]): string | undefined {
  let answer = "";
  for (const name of names) {
    const next = answer ? `${answer}, ${name}` : `Tools include: ${name}`;
    if (next.length >= MAX_ANSWER_CHARS) break;
    answer = next;
  }
  return answer ? `${answer}.` : undefined;
}

const SUBHEADING = /^ {0,3}###\s+(.+?)(?:\s+#+)?\s*$/;
const ISSUE_LINE = /^\s*\*\*(?:Issue|Problem|Symptoms?):?\*\*:?\s*(\S.*)$/i;
const FIX_LINE = /^\s*\*\*(?:Fix|Solution|Resolution):?\*\*:?\s*(\S.*)$/i;
// A bold label alone on its line ("**Agent not starting:**") titles the steps
// under it, as in a "### Common issues" group.
const LABEL_LINE = /^\s*\*\*([^*]+?)(?::\*\*|\*\*:)\s*$/;
const ISSUE_OR_FIX_LABEL = /^(?:issue|problem|symptoms?|fix|solution|resolution|cause)$/i;

/**
 * Problem/fix pairs from a Troubleshooting section, in the shapes the content
 * uses: "### Problem" subsections with prose under them, "**Problem:**" labels
 * over a list of steps, and an "**Issue:**" line followed by a "**Fix:**" or
 * "**Solution:**" paragraph.
 */
export function troubleshootingPairs(markdown: string): Array<{ problem: string; fix: string }> {
  const pairs: Array<{ problem: string; fix: string }> = [];
  // A fix paragraph ends at the next blank line; a heading or label block runs
  // to the next heading, label or issue.
  let open: { problem: string; lines: string[]; paragraph: boolean } | undefined;
  let issue: string | undefined;
  let fenced = false;
  const close = () => {
    if (open) {
      pairs.push({
        problem: faqPlainText(open.problem),
        fix: faqPlainText(open.lines.join("\n")),
      });
    }
    open = undefined;
  };
  for (const line of String(markdown || "").split("\n")) {
    if (line.trim().startsWith("```")) {
      if (open?.paragraph) close();
      fenced = !fenced;
    }
    if (!fenced) {
      const subheading = SUBHEADING.exec(line);
      if (subheading) {
        close();
        issue = undefined;
        open = { problem: subheading[1], lines: [], paragraph: false };
        continue;
      }
      const issueLine = ISSUE_LINE.exec(line);
      if (issueLine) {
        close();
        issue = issueLine[1];
        continue;
      }
      const fixLine = FIX_LINE.exec(line);
      if (fixLine && issue) {
        close();
        open = { problem: issue, lines: [fixLine[1]], paragraph: true };
        issue = undefined;
        continue;
      }
      const label = LABEL_LINE.exec(line);
      if (label && !ISSUE_OR_FIX_LABEL.test(label[1].trim())) {
        close();
        issue = undefined;
        open = { problem: label[1], lines: [], paragraph: false };
        continue;
      }
      if (open?.paragraph && !line.trim()) {
        close();
        continue;
      }
    }
    open?.lines.push(line);
  }
  close();
  return pairs.filter((pair) => pair.problem && pair.fix);
}

/** The title without a trailing " - Agents" style suffix, for natural questions. */
export function faqSubject(title: string): string {
  return title.replace(/\s+[-–—]\s+[^-–—]+$/, "").trim() || title.trim();
}

// Some entries list instructions ("Run `npx …` with …") where a command would
// go. The page prints the field as is, so the answer quotes it as text, minus
// the backticks, instead of setting a sentence in monospace.
const isProse = (text: string) => text.includes("`") || /^[A-Z][a-z]+\s/.test(text);
const proseText = (text: string) => text.replace(/`([^`\n]+)`/g, "$1");

// Fold shell line continuations; a command that still spans lines is a
// script, which a one-sentence answer would misquote.
const installCommand = (entry: EntryFaqSource) =>
  (entry.installCommand ?? "").replace(/\s*\\\r?\n\s*/g, " ").trim();

/**
 * A command entry's usage as the page shows it: its command syntax, or a slash
 * installCommand when there is none. Normalization drops a slash
 * installCommand once the command file is the copy payload, and only a
 * non-slash installCommand installs anything.
 */
function commandUsage(entry: EntryFaqSource): { syntax: string; name?: string } {
  if (entry.category !== "commands") return { syntax: "" };
  const install = installCommand(entry);
  const syntax = entry.commandSyntax?.trim() || (install.startsWith("/") ? install : "");
  if (!syntax || syntax.includes("\n")) return { syntax: "" };
  // The slash command it documents, so "Restore Code and Chat with /rewind"
  // is asked about as /rewind.
  return { syntax, name: /(?:^|\s)(\/[A-Za-z][\w:.-]*)/.exec(syntax)?.[1] };
}

function installPair(entry: EntryFaqSource, subject: string): EntryFaqPair | undefined {
  const install = installCommand(entry);
  const installs =
    entry.category === "mcp" ||
    (entry.category === "skills" && SKILL_INSTALL.test(install)) ||
    (entry.category === "commands" && !install.startsWith("/"));
  if (!install || !installs || install.includes("\n")) return undefined;
  const setup = entry.estimatedSetupTime?.trim();
  const lead = setup ? `Estimated setup time is ${setup}. ` : "";
  const q = `How do I install ${subject}?`;
  return isProse(install)
    ? { q, a: clipAnswer(`${lead}${proseText(install)}`) }
    : { q, a: `${lead}Install it with: ${install}`, command: install };
}

/**
 * Whether an MCP server's own code runs on the reader's machine. The repository
 * of a hosted server can hold only its clients or docs, and an entry of another
 * category can link the project it works on, so their licenses say nothing
 * about the listed software. `mcp-remote` is a local proxy to a hosted server.
 */
const runsLocally = (entry: EntryFaqSource) =>
  entry.category === "mcp" &&
  classifyTransport(entry) === "stdio (local)" &&
  !/\bmcp-remote\b/.test(`${entry.configSnippet} ${entry.installCommand}`);

/**
 * FAQ pairs for one entry, in display order. A question appears only when the
 * page shows its answer, so a thin entry gets a short FAQ and an empty one none.
 */
export function buildEntryFaq(entry: EntryFaqSource): EntryFaqPair[] {
  const subject = faqSubject(entry.title);
  const body = entry.body ?? "";
  const pairs: EntryFaqPair[] = [];
  const add = (pair: EntryFaqPair) => {
    if (!pair.q || !pair.a || pairs.some((existing) => existing.q === pair.q)) return false;
    pairs.push(pair);
    return true;
  };

  // A command is asked about by its slash name. The author question keeps the
  // entry title: an entry about the built-in /rewind is not by /rewind's author.
  const usage = commandUsage(entry);
  const description = clipAnswer(faqPlainText(entry.description ?? ""));
  if (description) {
    // A command entry without a slash command walks through a workflow, as a
    // guide does ("Configure MCP Servers in Claude Code").
    const guideLike =
      entry.category === "guides" ||
      entry.category === "collections" ||
      (entry.category === "commands" && !usage.name);
    const q = usage.name
      ? `What does ${usage.name} do?`
      : guideLike
        ? `What does ${subject} cover?`
        : `What is ${subject}?`;
    add({ q, a: description });
  }

  const install = installPair(entry, usage.name ?? subject);
  if (install) add(install);
  if (usage.name) {
    const q = `How do I run ${usage.name}?`;
    add(
      isProse(usage.syntax)
        ? { q, a: clipAnswer(proseText(usage.syntax)) }
        : { q, a: `Invoke it with: ${usage.syntax}`, command: usage.syntax },
    );
  }

  const tools = entry.category === "mcp" ? toolsAnswer(faqToolNames(body)) : undefined;
  if (tools) add({ q: `What tools does ${subject} provide?`, a: tools });

  const useCases = listAnswer("Use cases include:", faqListItems(bodySection(body, "Use Cases")));
  if (useCases) add({ q: `What can I use ${subject} for?`, a: useCases });

  const features = listAnswer("Features include:", faqListItems(bodySection(body, "Features")));
  if (features) add({ q: `What are the main features of ${subject}?`, a: features });

  const author = entry.author?.trim().replace(/\.+$/, "");
  if (author) {
    add({ q: `Who is the author of ${subject}?`, a: `The author of ${subject} is ${author}.` });
  }

  const license = runsLocally(entry) ? entry.repoStats?.license : undefined;
  if (license) {
    add({
      q: `What license does ${subject} use?`,
      a: `The source repository listed for ${subject} uses the ${license} license, according to GitHub.`,
    });
  }

  let troubleshooting = 0;
  for (const { problem, fix } of troubleshootingPairs(bodySection(body, "Troubleshooting"))) {
    if (troubleshooting >= MAX_TROUBLESHOOTING) break;
    if (problem.length > MAX_PROBLEM_CHARS) continue;
    // A heading that quotes its error message is quoted once, not twice.
    const bare = problem
      .replace(/[\s.:;!]+$/, "")
      .replace(/^["“'‘](.+)["”'’]$/, "$1")
      .replace(/[\s.:;!]+$/, "");
    const q = bare.endsWith("?") ? bare : `How do I fix “${bare}”?`;
    if (add({ q, a: clipAnswer(fix) })) troubleshooting += 1;
  }

  return pairs;
}
