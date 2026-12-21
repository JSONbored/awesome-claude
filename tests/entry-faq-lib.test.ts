import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { EntryFaqSource } from "../apps/web/src/lib/entry-faq-lib";
import {
  buildEntryFaq,
  clipAnswer,
  faqListItems,
  faqPlainText,
  faqSubject,
  troubleshootingPairs,
} from "../apps/web/src/lib/entry-faq-lib";
import { faqPageJsonLd } from "../apps/web/src/lib/faq-page-jsonld-lib";
import { repoRoot } from "./helpers/registry-fixtures";

const entry = (over: Partial<EntryFaqSource> = {}): EntryFaqSource => ({
  category: "mcp",
  title: "Filesystem MCP Server - MCP Servers",
  description: "Read, write and search local files from Claude.",
  author: "Anthropic",
  ...over,
});

const section = (title: string, markdown: string) => ({
  title,
  id: title.toLowerCase().replace(/\s+/g, "-"),
  markdown,
});

describe("faqPlainText", () => {
  it("keeps code spans verbatim, underscores included", () => {
    expect(faqPlainText("Exposes `read_file` and `write_file` tools.")).toBe(
      "Exposes read_file and write_file tools.",
    );
    expect(faqPlainText("Calls read_file_tool directly.")).toBe(
      "Calls read_file_tool directly.",
    );
  });

  it("strips emphasis, links, images, tags, headings and fenced code", () => {
    const markdown = [
      "## Setup",
      "**Fast** and _simple_ via [the docs](https://example.com). ![logo](x.png)",
      "<Callout>Heads up</Callout>",
      "```bash",
      "rm -rf /tmp/x",
      "```",
      "> Done.",
    ].join("\n");
    expect(faqPlainText(markdown)).toBe(
      "Setup Fast and simple via the docs. Heads up Done.",
    );
  });
});

describe("clipAnswer", () => {
  it("returns short text unchanged", () => {
    expect(clipAnswer("One. Two.", 40)).toBe("One. Two.");
  });

  it("keeps whole sentences, so the answer stays a prefix of the text", () => {
    const text = "First sentence here. Second sentence here. Third one.";
    const clipped = clipAnswer(text, 45);
    expect(clipped).toBe("First sentence here. Second sentence here.");
    expect(text.startsWith(clipped)).toBe(true);
  });

  it("cuts a single overlong sentence at a word and marks the cut", () => {
    const clipped = clipAnswer("word ".repeat(40).trim(), 50);
    expect(clipped.endsWith("…")).toBe(true);
    expect(clipped.length).toBeLessThanOrEqual(50);
    expect(clipped).not.toMatch(/\s…$/);
  });
});

describe("faqListItems", () => {
  it("folds wrapped lines into their item and skips nested items and code", () => {
    const markdown = [
      "Intro paragraph.",
      "",
      "- Two MCP tools: `acc_retrieve` for retrieval and `acc_act`",
      "  for actions such as `solve`.",
      "  - nested detail",
      "- Local-first storage.",
      "```bash",
      "- not a list item",
      "```",
      "1. Numbered item",
    ].join("\n");
    expect(faqListItems(markdown)).toEqual([
      "Two MCP tools: acc_retrieve for retrieval and acc_act for actions such as solve.",
      "Local-first storage.",
      "Numbered item",
    ]);
  });
});

describe("troubleshootingPairs", () => {
  it("reads ### subsections with prose fixes, ignoring headings in code", () => {
    const markdown = [
      "### Claude cannot find the tools",
      "",
      "Run `acc hosts-sync`, then restart Claude Code.",
      "",
      "```bash",
      "### not a heading",
      "```",
      "",
      "### First run is slow",
      "The installer downloads a model on first use.",
    ].join("\n");
    expect(troubleshootingPairs(markdown)).toEqual([
      {
        problem: "Claude cannot find the tools",
        fix: "Run acc hosts-sync, then restart Claude Code.",
      },
      {
        problem: "First run is slow",
        fix: "The installer downloads a model on first use.",
      },
    ]);
  });

  it("pairs **Issue:** lines with the **Fix:** or **Solution:** after them", () => {
    const markdown = [
      "**Issue:** Workflow fails after permission tightening",
      "**Fix:** Grant minimal additional scopes per job.",
      "",
      "**Issue:** Cannot pin action SHA",
      "**Solution:** Record an exception with owner approval.",
      "",
      "**Issue:** Orphan issue without a fix",
    ].join("\n");
    expect(troubleshootingPairs(markdown)).toEqual([
      {
        problem: "Workflow fails after permission tightening",
        fix: "Grant minimal additional scopes per job.",
      },
      {
        problem: "Cannot pin action SHA",
        fix: "Record an exception with owner approval.",
      },
    ]);
  });

  it("keeps a fix paragraph that wraps onto the next lines", () => {
    const markdown = [
      "**Issue:** A formatter changes `***` to `---`<br />",
      "**Fix:** Install `mdformat-wiki`, remove a conflicting",
      "`mdformat-frontmatter` plugin, or exclude the wiki root.",
      "",
      "Unrelated closing paragraph.",
    ].join("\n");
    expect(troubleshootingPairs(markdown)).toEqual([
      {
        problem: "A formatter changes *** to ---",
        fix: "Install mdformat-wiki, remove a conflicting mdformat-frontmatter plugin, or exclude the wiki root.",
      },
    ]);
  });
});

describe("buildEntryFaq", () => {
  const command =
    "claude mcp add filesystem -- npx -y @modelcontextprotocol/server-filesystem";
  const mcp = entry({
    installCommand: command,
    estimatedSetupTime: "5 minutes",
    sections: [
      section(
        "Use Cases",
        "- Let Claude edit project files\n- Search a directory tree",
      ),
      section(
        "Features",
        "- Read and write files\n- Move files and create directories",
      ),
      section(
        "Troubleshooting",
        "### Access denied outside allowed directories\n\nAdd the directory to the server arguments, then restart the client.",
      ),
    ],
  });

  it("asks only what the page answers, in display order", () => {
    expect(buildEntryFaq(mcp)).toEqual([
      {
        q: "What is Filesystem MCP Server?",
        a: "Read, write and search local files from Claude.",
      },
      {
        q: "How do I install Filesystem MCP Server?",
        a: `Estimated setup time is 5 minutes. Install it with: ${command}`,
        command,
      },
      {
        q: "What can I use Filesystem MCP Server for?",
        a: "Use cases include: Let Claude edit project files; Search a directory tree.",
      },
      {
        q: "What are the main features of Filesystem MCP Server?",
        a: "Features include: Read and write files; Move files and create directories.",
      },
      {
        q: "Who is the author of Filesystem MCP Server?",
        a: "The author of Filesystem MCP Server is Anthropic.",
      },
      {
        q: "How do I fix “Access denied outside allowed directories”?",
        a: "Add the directory to the server arguments, then restart the client.",
      },
    ]);
  });

  it("feeds faqPageJsonLd exactly the text the page renders", () => {
    const pairs = buildEntryFaq(mcp);
    const ld = faqPageJsonLd(pairs);
    expect(
      ld.mainEntity.map((question) => [
        question.name,
        question.acceptedAnswer.text,
      ]),
    ).toEqual(pairs.map((pair) => [pair.q, pair.a]));
    // The page sets the command in monospace by slicing it off the answer.
    for (const pair of pairs) {
      if (pair.command) expect(pair.a.endsWith(pair.command)).toBe(true);
    }
  });

  it("answers how to run a command with its listed usage", () => {
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "Deploy Readiness",
        installCommand: "/deploy-readiness [env]",
        estimatedSetupTime: "2 minutes",
      }),
    );
    expect(pairs[1]).toEqual({
      q: "How do I run Deploy Readiness?",
      a: "Invoke it with: /deploy-readiness [env]",
      command: "/deploy-readiness [env]",
    });
  });

  it("leaves out install answers a single line would misquote", () => {
    const hook = buildEntryFaq(
      entry({
        category: "hooks",
        installCommand:
          "mkdir -p .claude/hooks && touch .claude/hooks/check.sh",
      }),
    );
    expect(hook.some((pair) => pair.command)).toBe(false);

    const script = buildEntryFaq(
      entry({ installCommand: "mkdir -p .claude\ncat > .claude/x.sh <<'EOF'" }),
    );
    expect(script.some((pair) => pair.command)).toBe(false);

    const continued = buildEntryFaq(
      entry({
        installCommand: "claude mcp add files \\\n  -- npx -y server-files",
      }),
    );
    expect(continued.find((pair) => pair.command)?.command).toBe(
      "claude mcp add files -- npx -y server-files",
    );
  });

  it("words the first question for guides and drops title suffixes", () => {
    expect(
      buildEntryFaq(
        entry({ category: "guides", title: "Securing Agent Workflows" }),
      )[0]?.q,
    ).toBe("What does Securing Agent Workflows cover?");
    expect(faqSubject("Code Reviewer Agent - Agents")).toBe(
      "Code Reviewer Agent",
    );
    expect(faqSubject("claude-code-router")).toBe("claude-code-router");
  });

  it("caps troubleshooting at three distinct questions", () => {
    const body = ["A", "A", "B", "C", "D"]
      .map((name) => `### Error ${name}\n\nFix for ${name}.`)
      .join("\n\n");
    const pairs = buildEntryFaq(
      entry({ author: "", sections: [section("Troubleshooting", body)] }),
    );
    expect(pairs.map((pair) => pair.q)).toEqual([
      "What is Filesystem MCP Server?",
      "How do I fix “Error A”?",
      "How do I fix “Error B”?",
      "How do I fix “Error C”?",
    ]);
  });

  it("quotes a heading that already quotes its error message once", () => {
    const pairs = buildEntryFaq(
      entry({
        author: "",
        sections: [
          section(
            "Troubleshooting",
            '### "Form action not being called"\n\nAdd a name to the form action.\n\n### Why does the build fail?\n\nPin the Node version.',
          ),
        ],
      }),
    );
    expect(pairs.slice(1).map((pair) => pair.q)).toEqual([
      "How do I fix “Form action not being called”?",
      "Why does the build fail?",
    ]);
  });

  it("returns nothing for an entry with nothing to answer", () => {
    expect(buildEntryFaq(entry({ description: "", author: "" }))).toEqual([]);
  });
});

describe("entry page FAQ wiring", () => {
  const routeSource = fs.readFileSync(
    path.join(repoRoot, "apps/web/src/routes/entry.$category.$slug.tsx"),
    "utf8",
  );

  it("builds the FAQPage script and the visible block from the same pairs", () => {
    expect(routeSource).toContain('from "@/lib/entry-faq-lib"');
    expect(routeSource).toContain('from "@/lib/faq-page-jsonld-lib"');
    expect(routeSource).toContain("const faqs = buildEntryFaq(e);");
    expect(routeSource).toContain("faqPageJsonLd(faqs)");
    expect(routeSource).toContain(
      "useMemo(() => buildEntryFaq(entry), [entry])",
    );
    expect(routeSource).toContain('<DossierSection id="faq"');
  });
});
