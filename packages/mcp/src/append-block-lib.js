/**
 * Adds the text of an entry to a file that has other text in it: a rule to
 * AGENTS.md, a server to Codex's config.toml.
 *
 * Codex does not start when its config defines one table or key twice. So a
 * server goes in only when the file does not define any part of it yet.
 */

const QUOTED = String.raw`"(?:\\.|[^"\\])*"|'[^']*'`;
const HEADER = new RegExp(`^\\s*\\[((?:${QUOTED}|[^[\\]"'])+)\\]\\s*(?:#.*)?$`);
const KEY = new RegExp(`^((?:${QUOTED}|[\\w.\\- \\t])+?)=`);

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
  for (const line of text.split("\n")) {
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

/**
 * The outcome of adding `content` to a file, as `applyStep` returns it.
 *
 * `installed` is the text that an earlier install added: the text itself while
 * the file still has it as it was, "" when it does not, and undefined when
 * there was no earlier install.
 */
export function appendBlock(existing, content, { toml, installed, force }) {
  const text = existing.replaceAll("\r\n", "\n");
  const block = content.trim();
  const old = installed || (text.includes(block) ? block : "");
  const twice = toml && definedTwice(old ? text.replace(old, "") : text, block);
  if (twice)
    return {
      status: "conflict",
      message: `The file already defines ${twice}. Codex does not start when something is defined twice, so change it by hand.`,
    };
  if (old === block) return { status: "unchanged" };
  if (installed === "" && !toml && !force)
    return {
      status: "conflict",
      message:
        "The text of the earlier install has changed since. Edit it by hand, or use --force to add the new text at the end.",
    };
  const gap = /^$|\n\n$/.test(text) ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  const result = old
    ? text.replace(old, () => block)
    : `${text}${gap}${content}`;
  return {
    status: "update",
    content: existing.includes("\r\n")
      ? result.replaceAll("\n", "\r\n")
      : result,
  };
}
