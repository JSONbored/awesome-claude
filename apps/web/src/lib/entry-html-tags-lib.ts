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

/** Formatting the page leaves out while it keeps the text inside. */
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

const RAW_TAG = /<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?\/?>/g;

/**
 * Splits raw tags into markup and text. Any tag outside the lists is text the
 * author meant to show, such as `<server-url>` or `<script setup>`.
 */
export function replaceRawTags(
  source: string,
  replace: { markup: (tag: string) => string; text: (tag: string) => string },
): string {
  return source.replace(RAW_TAG, (tag: string, name: string) =>
    MARKUP_TAGS.has(name.toLowerCase()) ? replace.markup(tag) : replace.text(tag),
  );
}
