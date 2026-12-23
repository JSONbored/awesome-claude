// Checks the folder of a skill against https://agentskills.io/specification and against
// what Claude Code does with it. It reads text alone and runs nothing.

import { scanDangerousShellPatterns } from "@heyclaude/registry/command-safety";
import { keysInText } from "../../../../integrations/plugin/skills/check-setup/scripts/keys.mjs";

export type SkillFile = { path: string; text?: string; size: number };

export type SkillCheck = {
  name: string;
  description: string;
  /** The files that a skill can run. */
  scripts: string[];
  errors: string[];
  warnings: string[];
};

const SCRIPT = /\.(?:sh|bash|zsh|fish|ps1|bat|cmd|py|rb|pl|js|mjs|cjs|ts|lua)$/i;
const LINK =
  /\[[^\]\n]{0,200}\]\((?![a-z][\w+.-]*:|#)([^)\s]{1,500})|`((?:scripts|references|assets)\/[^`\s]{1,500})/gi;
const EXAMPLE = /x{4}|your|example|placeholder/i;
/** A first block and a SKILL.md of this size are a mistake of another kind. */
const MOST_FRONT_MATTER = 20_000;
const MOST_TEXT = 500_000;
/** `<name>`, `*` and the like stand for a file that the text does not name. */
const PATTERN = /[<>*{}$]|\.\.\./;

/** `my%20guide.md` as the file is called. */
function decoded(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** The path without `.`, `..` and the empty parts, or null where it leaves the folder. */
function clean(path: string): string | null {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/");
}

/** A value cannot begin with these, or with a list or a block that something follows. */
const WRONG_START = /^(?:[@`%*\]},]|\[[^\]]*\]\s*[^\s#]|\{[^}]*\}\s*[^\s#])/;
/** A value in quotes, and the first sign behind them. */
const QUOTED = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'(?!'))\s*(\S?)/;

/**
 * The texts at the top level of the front matter, also those over several lines, and the first
 * thing that keeps YAML from reading it.
 */
function frontmatterOf(text: string) {
  const end = /^---[ \t]*$/m.exec(text.slice(4, MOST_FRONT_MATTER))?.index;
  if (!/^---[ \t]*\r?\n/.test(text) || end === undefined) return null;
  const fields: Record<string, string> = {};
  const quoted: string[] = [];
  const mistakes: string[] = [];
  let field = "";
  // Text without quotes ends at a comment. In a block behind | or >, a # is a # and a : is a :.
  let kind: "plain" | "block" | "other" = "other";
  for (const line of text.slice(4, 4 + end).split(/\r?\n/)) {
    const [, name, rest = ""] = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line) ?? [];
    if (!name && kind !== "block" && /^\s*#/.test(line)) kind = "other";
    else if (name || (field && /^\s+\S/.test(line))) {
      let value = (name ? rest : line).trim();
      if (name) {
        field = name;
        fields[name] = "";
        if (/^[|>][\d+-]*(?:\s+#.*)?$/.test(value)) {
          kind = "block";
          continue;
        }
        kind = /^[^"'[{#]/.test(value) ? "plain" : "other";
        if (value.startsWith("#")) value = "";
        if (/^["']/.test(value)) quoted.push(name);
        if (WRONG_START.test(value)) mistakes.push(`The ${name} begins with ${value[0]}.`);
      }
      if (kind === "plain") {
        value = value.replace(/\s+#.*$/, "");
        if (/:(?:\s|$)/.test(value))
          mistakes.push(`The ${field} has a colon with a space behind it.`);
      }
      fields[field] = `${fields[field]} ${value}`.trim();
    }
  }
  for (const name of quoted) {
    const value = fields[name];
    const next = QUOTED.exec(value)?.[1];
    if (next === undefined) mistakes.push(`The ${name} has no closing quote.`);
    else if (next && next !== "#") mistakes.push(`The ${name} goes on behind the closing quote.`);
    const inner = value.replace(/^(["'])([\s\S]*)\1(?:\s+#.*)?$/, "$2");
    fields[name] = value.startsWith("'") ? inner.replaceAll("''", "'") : inner;
  }
  return { fields, mistake: mistakes[0] };
}

export function checkSkill(input: SkillFile[]): SkillCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const files = input.map((file) => ({ ...file, path: clean(file.path) ?? file.path }));
  const named = (file: SkillFile) => file.path.split("/").pop();

  // A browser gives the paths with the name of the chosen folder in front.
  const byDepth = files
    .filter((file) => named(file) === "SKILL.md")
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  const skill = byDepth.find((file) => file.path.split("/").length <= 2);
  const folder = skill?.path.includes("/") ? skill.path.split("/")[0] : "";
  const own = files.map((file) => file.path);
  const scripts = own.filter((path) => SCRIPT.test(path));

  for (const { path, text, size } of files) {
    if (keysInText(text ?? "").some((key) => !EXAMPLE.test(key)))
      warnings.push(`${path} holds what looks like a key. Everyone with the skill can read it.`);
    const risky = scanDangerousShellPatterns(text);
    if (risky.length) warnings.push(`${path} has a command to look at first: ${risky.join(", ")}.`);
    if (size > 2_000_000) warnings.push(`${path} is large: ${Math.round(size / 1_000_000)} MB.`);
  }

  if (!skill) {
    errors.unshift(
      byDepth.length
        ? `${byDepth[0].path} is too deep. Agents look for SKILL.md in the folder of the skill itself.`
        : "There is no SKILL.md in this folder.",
    );
    return { name: "", description: "", scripts, errors, warnings };
  }

  const text = (skill.text ?? "").slice(0, MOST_TEXT);
  const front = frontmatterOf(text);
  const { name = "", description = "", compatibility = "" } = front?.fields ?? {};
  if (!front) {
    errors.push(
      "SKILL.md does not begin with a block between two lines of ---. Agents read the name and the description there.",
    );
  } else {
    if (front.mistake)
      errors.push(
        `${front.mistake} Put all of it in quotes, because agents read none of the first block otherwise.`,
      );
    if (!name) errors.push("There is no name.");
    else if (name.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
      errors.push(
        `The name "${name}" is not allowed: only small letters, numbers and single hyphens, up to 64 characters.`,
      );
    else if (folder && name !== folder)
      warnings.push(`The name "${name}" and the folder "${folder}" should be the same.`);

    if (!description) errors.push("There is no description. An agent picks a skill by it.");
    else if (description.length > 1024)
      errors.push(
        `The description has ${description.length} characters. The standard allows 1,024.`,
      );
    else if (description.length < 40)
      warnings.push("The description is short. Say what the skill does and when to use it.");
    if (compatibility.length > 500)
      errors.push(
        `The compatibility has ${compatibility.length} characters. The standard allows 500.`,
      );
  }

  const lines = text.split("\n").length;
  if (lines > 500)
    warnings.push(
      `SKILL.md has ${lines} lines. An agent loads all of them, so move parts above 500 into files of their own.`,
    );

  // A link in a piece of code is an example.
  const body = text
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, "")
    .replace(/(\n[ \t]*\n)((?:(?: {4}|\t).*(?:\n|$))+)/g, (all, gap: string, block: string) =>
      // The items of an inner list begin like this, too.
      /^\s*(?:[-*+]|\d+[.)])\s/.test(block) ? all : gap,
    )
    .replace(/`[^`\n]*`/g, (code) => (/\]\(/.test(code) ? "" : code));
  const seen = new Set<string>();
  for (const [, link, code] of body.matchAll(LINK)) {
    const target = decoded((link ?? code).split(/[#?]/)[0]);
    if (seen.has(target) || PATTERN.test(target) || !/[./]/.test(target)) continue;
    seen.add(target);
    const path = clean(folder ? `${folder}/${target}` : target);
    if (path === null || (folder && !path.startsWith(`${folder}/`)))
      warnings.push(
        `SKILL.md links ${target}, which is outside its folder. It is missing where somebody installs this skill alone.`,
      );
    else if (own.some((file) => file === path || file.startsWith(`${path}/`))) continue;
    else if (link) errors.push(`SKILL.md links ${target}, which is not in the folder.`);
    else warnings.push(`SKILL.md names ${target}, which is not in the folder. Is it an example?`);
  }

  return { name, description, scripts, errors, warnings };
}
