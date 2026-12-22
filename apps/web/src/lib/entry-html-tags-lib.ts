// Which raw HTML tags in an entry's markdown are markup. The body renderer and
// the FAQ builder share this list, so an answer reads as the page does.

/** Tags the page renders. */
export const RENDERED_TAGS = [
  "a",
  "blockquote",
  "br",
  "code",
  "em",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "strong",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
];

/** Formatting the page leaves out while it keeps the text inside, and h1, which it renders one level down. */
const UNWRAPPED_TAGS = [
  "abbr",
  "article",
  "b",
  "caption",
  "center",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "font",
  "h1",
  "i",
  "ins",
  "kbd",
  "mark",
  "picture",
  "s",
  "section",
  "small",
  "source",
  "span",
  "sub",
  "summary",
  "sup",
  "tfoot",
  "u",
];

const MARKUP_TAGS = new Set([...RENDERED_TAGS, ...UNWRAPPED_TAGS]);

/**
 * Whether a raw tag is markup. Any other tag, such as `<server-url>` or
 * `<script setup>`, is text the author meant to show.
 */
export const isMarkupTag = (name: string) => MARKUP_TAGS.has(name.toLowerCase());

// A quoted attribute can hold ">" and a comment can hold a tag, so each counts
// as one unit.
const TAG = /<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s(?:"[^"]*"|'[^']*'|[^<>"'])*)?\/?>/;
const RAW_TAG = new RegExp(`<!--[\\s\\S]*?-->|${TAG.source}`, "g");
const LEADING_TAG = new RegExp(`^${TAG.source}`);

/** The tag `source` opens with when it is text, not markup. */
export function leadingTextTag(source: string): string | undefined {
  const tag = LEADING_TAG.exec(source);
  return tag && !isMarkupTag(tag[1]) ? tag[0] : undefined;
}

/** Splits raw tags into markup, which includes comments, and text. */
export function replaceRawTags(
  source: string,
  replace: { markup: (tag: string) => string; text: (tag: string) => string },
): string {
  return source.replace(RAW_TAG, (tag: string, name?: string) =>
    name === undefined || isMarkupTag(name) ? replace.markup(tag) : replace.text(tag),
  );
}
