import prettier from "prettier";
import { describe, expect, it } from "vitest";

import { escapeReadmeText } from "../scripts/lib/readme-markdown.mjs";

// Each case is what Prettier 3.8 (Trunk Check's pinned release) prints for the
// raw text. Prettier 3.10 prints the raw text unchanged, so a generator that
// left the escaping to the workspace Prettier wrote a README Trunk refused.
const cases: Array<[string, string]> = [
  ["tv.* tools", "tv.\\* tools"],
  [".claude/commands/*.md", ".claude/commands/\\*.md"],
  ["a ** b", "a \\*\\* b"],
  ["snake_case and foo_bar_baz", "snake_case and foo_bar_baz"],
  ["x _y end_", "x \\_y end\\_"],
  ["(_a) a_.b a._b", "(\\_a) a\\_.b a.\\_b"],
  ["a__b __init__.py", "a\\_\\_b \\_\\_init\\_\\_.py"],
  ["_foo_ stays literal", "\\_foo\\_ stays literal"],
  ["plain prose, no change", "plain prose, no change"],
];

function entryLine(text: string) {
  return `- **[${text}](https://heyclau.de/entry/tools/x)** - ${text}\n`;
}

describe("escapeReadmeText", () => {
  it.each(cases)("escapes %j as Prettier 3.8 prints it", (raw, escaped) => {
    expect(escapeReadmeText(raw)).toBe(escaped);
  });

  it.each(cases)(
    "leaves %j a fixed point of the workspace Prettier",
    async (raw) => {
      const line = entryLine(escapeReadmeText(raw));
      expect(await prettier.format(line, { parser: "markdown" })).toBe(line);
    },
  );

  it("treats a missing value as empty prose", () => {
    expect(escapeReadmeText(undefined)).toBe("");
  });
});
