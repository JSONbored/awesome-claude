/**
 * Adds the text of an entry to a file that has other text in it: a rule to
 * AGENTS.md, a server to Codex's config.toml.
 *
 * Codex does not start when its config defines one table or key twice. So a
 * server goes in only when the file does not define any part of it yet.
 */

// A text on one line.
const QUOTED = String.raw`"(?:\\.|[^"\\\n])*"|'[^'\n]*'`;
const HEADER = new RegExp(`^\\s*\\[((?:${QUOTED}|[^[\\]"'])+)\\]\\s*(?:#.*)?$`);
const KEY = new RegExp(`^((?:${QUOTED}|[\\w.\\- \\t])+?)=`);
// A text of several lines can hold anything, also what looks like a table. The
// end of each part is optional, so that one without an end takes no longer.
const LONG_TEXT =
  /("""(?:\\[^]|[^\\])*?(?:"""|$)|'''[^]*?(?:'''|$))|"(?:\\.|[^"\\\n])*"?|'[^'\n]*'?|#[^\n]*/g;

/** The names in a dotted one: `a."b.c"` is a and b.c. */
function namesIn(dotted) {
  const part = /\s*(?:"((?:\\.|[^"\\])*)"|'([^']*)'|([\w-]+))\s*(\.|$)/y;
  const names = [];
  for (let found; (found = part.exec(dotted));) {
    names.push(found[1] ?? found[2] ?? found[3]);
    if (!found[4]) return names;
  }
  return undefined;
}

/**
 * The tables and keys that a config defines, line by line: `{ table }` for a
 * header, and `{ table, path }` for a key with the table that it stands in.
 */
function definitionsIn(text) {
  const found = [];
  let table = [];
  const lines = text
    .replace(LONG_TEXT, (all, long) => (long ? '""' : all))
    .split("\n");
  for (const line of lines) {
    const header = HEADER.exec(line)?.[1];
    const key = KEY.exec(line)?.[1];
    if (header || /^\s*\[\[/.test(line)) {
      // Nothing can clash with a list of tables, which has no name here.
      table = (header && namesIn(header)) ?? [undefined];
      found.push({ table });
    } else if (key) {
      const names = namesIn(key.trim());
      if (names) found.push({ table, path: [...table, ...names] });
    }
  }
  return found;
}

const startsWith = (names, start) =>
  start.every((name, index) => names[index] === name);

/** Whether a config cannot hold these two definitions at once. */
function clash(one, other) {
  if (!one.path && !other.path)
    return (
      one.table.length === other.table.length &&
      startsWith(one.table, other.table)
    );
  if (one.path && other.path) return false;
  // A key makes the tables in its name, and nothing can extend its value.
  const { table, path } = one.path ? one : other;
  const header = one.path ? other.table : one.table;
  return (
    header.length > table.length &&
    (startsWith(path, header) || startsWith(header, path))
  );
}

/** What a config and a block for it both define, or undefined. */
function definedTwice(text, block) {
  const existing = definitionsIn(text);
  for (const own of definitionsIn(block)) {
    const other = existing.find((one) => clash(one, own));
    if (other) return (other.path ?? other.table).slice(0, 2).pop();
  }
  return undefined;
}

/** Whether a text defines servers for Codex and nothing else. */
export const isServerBlock = (block) =>
  /^\s*\[/.test(block) &&
  definitionsIn(block).every(
    ({ table }) => table[0] === "mcp_servers" && table.length > 1,
  );

/** Whether a table that ends where `after` begins has no more lines there. */
export function tableEnds(after) {
  const next = after
    .split("\n")
    .find((line) => line.trim() && !/^\s*#/.test(line));
  return next === undefined || /^\s*\[/.test(next);
}

/** The text with the line ends that most lines of `example` have. */
function withLineEnds(text, example) {
  const windows = example.split("\r\n").length - 1;
  const all = example.split("\n").length - 1;
  return windows > all / 2 ? text.replaceAll("\n", "\r\n") : text;
}

/**
 * The outcome of adding `content` to a file, as `applyStep` returns it.
 *
 * `installed` is where the text of an earlier install is, `{ start, end }` in
 * the file with plain line ends. It is null when the file does not have that
 * text as it was, and undefined when there was no earlier install. An `update`
 * does not bring back what somebody took out.
 */
export function appendBlock(existing, content, options) {
  const { toml, installed, update, force } = options;
  const text = existing.replaceAll("\r\n", "\n");
  const block = content.trim();
  const same = text.indexOf(block);
  const old =
    installed ??
    (same < 0 ? undefined : { start: same, end: same + block.length });
  const [before, after] = old
    ? [text.slice(0, old.start), text.slice(old.end)]
    : [text, ""];

  const twice = toml && definedTwice(before + after, block);
  if (twice)
    return {
      status: "conflict",
      message: `The file already defines ${twice}. Codex does not start when something is defined twice, so change it by hand.`,
    };
  if (old && text.slice(old.start, old.end) === block)
    return { status: "unchanged" };
  if (!old && installed === null && !force) {
    if (toml && update) return { status: "removed" };
    if (!toml)
      return {
        status: "conflict",
        message:
          "The text of the earlier install has changed since. Edit it by hand, or use --force to add the new text at the end.",
      };
  }
  if (old)
    return {
      status: "update",
      content: withLineEnds(before + block + after, existing),
    };
  const gap = /^$|\n\n$/.test(text) ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return {
    status: "update",
    content: existing + withLineEnds(gap + content, existing),
  };
}
