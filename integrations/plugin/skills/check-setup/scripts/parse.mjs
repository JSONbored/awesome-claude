// Reads the settings files of the apps: JSON with comments, and TOML.

// A string, a comment, or a comma at the end of a list.
const JSON_EXTRAS =
  /"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*.*?(?:\*\/|$)|,(?=(?:\s|\/\/[^\n]*|\/\*.*?\*\/)*[}\]])/gs;

/** JSON as editors write it, with comments and commas at the end of a list. */
export function parseJson(text) {
  // Lines stay, so that an error names the right one.
  const plain = text.replace(JSON_EXTRAS, (part) =>
    part.startsWith('"') ? part : part.replace(/[^\n]/g, ""),
  );
  return JSON.parse(plain);
}

const table = () => Object.create(null);

/**
 * The part of TOML that Codex uses: tables, strings, lists, inline tables,
 * numbers and booleans. Throws a SyntaxError that names the line.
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

  const string = () => {
    const long = take(/"""[^]*?"""|'''[^]*?'''/y);
    if (long) return long.slice(3, -3);
    const literal = take(/'[^'\n]*'/y);
    if (literal) return literal.slice(1, -1);
    const basic = take(/"(?:\\.|[^"\\\n])*"/y);
    if (!basic) fail();
    return basic
      .slice(1, -1)
      .replace(/\\(?:u([\da-f]{4})|(.))/gi, (_all, code, char) =>
        code
          ? String.fromCharCode(Number.parseInt(code, 16))
          : ({ n: "\n", t: "\t" }[char] ?? char),
      );
  };

  const name = () => {
    const parts = [];
    do {
      space();
      const word = take(/[\w-]+/y);
      parts.push(word || string());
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
    inside(parent, parts)[last] = value();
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
    const word = take(/[^\s,\]}#]+/y);
    if (!word) fail();
    if (word === "true" || word === "false") return word === "true";
    const number = Number(word.replaceAll("_", ""));
    return Number.isNaN(number) ? word : number;
  };

  const root = table();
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
    } else pair(current);
  }
  return root;
}
