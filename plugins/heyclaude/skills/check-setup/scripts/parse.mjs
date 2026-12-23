// Reads the settings files of the apps: JSON with comments, and TOML.

// One that has no end takes the rest, so that nobody looks for the end again.
const STRING = String.raw`"(?:\\.|[^"\\])*(?:"|$)`;
const COMMENTS = new RegExp(`${STRING}|//[^\\n]*|/\\*[^]*?(?:\\*/|$)`, "g");
const LAST_COMMAS = new RegExp(`${STRING}|,(?=\\s*[}\\]])`, "g");

/** JSON as editors write it, with comments and commas at the end of a list. */
export function parseJson(text) {
  // Spaces take the place of what goes, so an error names the right line.
  const blank = (part) =>
    part.startsWith('"') ? part : part.replace(/[^\n]/g, " ");
  return JSON.parse(text.replace(COMMENTS, blank).replace(LAST_COMMAS, blank));
}

const table = () => Object.create(null);

const ESCAPES = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  '"': '"',
  "\\": "\\",
};

/**
 * The part of TOML that Codex uses: tables, strings, lists, inline tables,
 * numbers and booleans. Throws a SyntaxError that names the line, also for the
 * mistakes that make Codex refuse the file: a table or a name that is there
 * twice, and a backslash that starts no escape.
 */
export function parseToml(text) {
  let at = 0;

  const fail = () => {
    throw new SyntaxError(`line ${text.slice(0, at).split("\n").length}`);
  };
  /** The text that `pattern` matches here, which must be sticky. */
  const take = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text)?.[0] ?? "";
    at += found.length;
    return found;
  };
  const expect = (mark) => {
    if (!text.startsWith(mark, at)) fail();
    at += mark.length;
  };
  const blank = () => take(/(?:\s|#[^\n]*)*/y);
  const space = () => take(/[ \t]*/y);

  const unescape = (raw) =>
    raw.replace(/\\(?:u([\da-f]{4})|U([\da-f]{8})|(.))/gis, (_all, ...parts) =>
      parts[0] || parts[1]
        ? String.fromCodePoint(Number.parseInt(parts[0] ?? parts[1], 16))
        : (ESCAPES[parts[2]] ?? fail()),
    );

  const string = () => {
    const long = take(/"""[^]*?"""|'''[^]*?'''/y);
    if (long) return long.slice(3, -3);
    const literal = take(/'[^'\n]*'/y);
    if (literal) return literal.slice(1, -1);
    const basic = take(/"(?:\\.|[^"\\\n])*"/y);
    return basic ? unescape(basic.slice(1, -1)) : fail();
  };

  const name = () => {
    const parts = [];
    do {
      space();
      parts.push(take(/[\w-]+/y) || string());
      space();
    } while (take(/\./y));
    return parts;
  };

  /** The table that `parts` name, inside `parent`. Makes the missing ones. */
  const inside = (parent, parts) =>
    parts.reduce((outer, part) => {
      const inner = (outer[part] ??= table());
      if (typeof inner !== "object") fail();
      return Array.isArray(inner) ? inner[inner.length - 1] : inner;
    }, parent);

  const pair = (parent) => {
    const parts = name();
    expect("=");
    space();
    const last = parts.pop();
    const target = inside(parent, parts);
    if (last in target) fail();
    target[last] = value();
  };

  const items = (close, item) => {
    for (blank(); !text.startsWith(close, at); blank()) {
      item();
      blank();
      if (!take(/,/y) && !text.startsWith(close, at)) fail();
    }
    at++;
  };

  const value = () => {
    if (/["']/.test(text[at])) return string();
    if (take(/\[/y)) {
      const list = [];
      items("]", () => list.push(value()));
      return list;
    }
    if (take(/\{/y)) {
      const inline = table();
      items("}", () => pair(inline));
      return inline;
    }
    // A date and its time can have a space between them.
    const word =
      take(/\d{4}-\d\d-\d\d \d\d:[\d:.]+(?:Z|[+-]\d\d:\d\d)?/iy) ||
      take(/[^\s,\]}#]+/y);
    if (!word) fail();
    if (word === "true" || word === "false") return word === "true";
    const number = Number(word.replaceAll("_", ""));
    return Number.isNaN(number) ? word : number;
  };

  /** Nothing but a comment can follow on the same line. */
  const lineEnd = () => {
    space();
    if (at < text.length && !/[\r\n#]/.test(text[at])) fail();
  };

  const root = table();
  const opened = new Set();
  let current = root;
  for (blank(); at < text.length; blank()) {
    if (take(/\[\[/y)) {
      const parts = name();
      expect("]]");
      const last = parts.pop();
      (inside(root, parts)[last] ??= []).push(table());
      current = inside(root, [...parts, last]);
    } else if (take(/\[/y)) {
      current = inside(root, name());
      expect("]");
      if (opened.has(current)) fail();
      opened.add(current);
    } else pair(current);
    lineEnd();
  }
  return root;
}
