import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { EntryFaqSource } from "../apps/web/src/lib/entry-faq-lib";
import {
  bodySection,
  buildEntryFaq,
  clipAnswer,
  faqListItems,
  faqPlainText,
  faqSubject,
  faqToolNames,
  troubleshootingPairs,
} from "../apps/web/src/lib/entry-faq-lib";
import { faqPageJsonLd } from "../apps/web/src/lib/faq-page-jsonld-lib";
import { normalizeEntryDetailPayload } from "../apps/web/src/lib/content-artifact-lib";
import {
  buildEntry,
  type RegistryEntry,
} from "../apps/web/src/data/entry-normalize";
import {
  loadDirectoryEntries,
  readDataJson,
  repoRoot,
} from "./helpers/registry-fixtures";

const entry = (over: Partial<EntryFaqSource> = {}): EntryFaqSource => ({
  category: "mcp",
  title: "Filesystem MCP Server - MCP Servers",
  description: "Read, write and search local files from Claude.",
  author: "Anthropic",
  ...over,
});

const body = (...sections: Array<[string, string]>) =>
  sections
    .map(([title, markdown]) => `## ${title}\n\n${markdown}`)
    .join("\n\n");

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
      "<div>Heads up</div>",
      "```bash",
      "rm -rf /tmp/x",
      "```",
      "> Done.",
    ].join("\n");
    expect(faqPlainText(markdown)).toBe(
      "Setup Fast and simple via the docs. Heads up Done.",
    );
  });

  it("keeps list steps apart once their lines are joined", () => {
    expect(faqPlainText("Steps:\n- one\n- two\n\n1. three")).toBe(
      "Steps: one; two; three",
    );
  });

  it("shows escaped characters the way the page renders them", () => {
    expect(
      faqPlainText("Count with count(\\*) and \\_id, not \\*emphasis\\*."),
    ).toBe("Count with count(*) and _id, not *emphasis*.");
    expect(faqPlainText('Format with printf \\"%.2f\\" first.')).toBe(
      'Format with printf "%.2f" first.',
    );
  });

  it("drops only markup and keeps other tags and an autolink's URL", () => {
    expect(
      faqPlainText('Use grep "<script" -A 200 or run login <your_user_name>.'),
    ).toBe('Use grep "<script" -A 200 or run login <your_user_name>.');
    // The page drops markup but keeps its text; a line break reads as a space.
    expect(
      faqPlainText("Exclude <b>all</b> <template> blocks.<br />Then retry."),
    ).toBe("Exclude all <template> blocks. Then retry.");
    expect(faqPlainText('Match <script lang=\\"ts\\"> too.')).toBe(
      'Match <script lang="ts"> too.',
    );
    // Comments are not on the page, and marks this code uses cannot be input.
    expect(
      faqPlainText("`\uE0000\uE000` ok <!-- not <shown --> here\uE002."),
    ).toBe("0 ok here.");
    expect(faqPlainText("See <https://example.com/docs> first.")).toBe(
      "See https://example.com/docs first.",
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

  it("prefers to cut a long list at a step", () => {
    expect(
      clipAnswer("alpha beta gamma; delta epsilon zeta; eta theta iota", 45),
    ).toBe("alpha beta gamma; delta epsilon zeta…");
  });
});

describe("bodySection", () => {
  it("returns one ## section, ignoring headings inside code", () => {
    const markdown = [
      "## Overview",
      "Intro.",
      "## Features",
      "- One",
      "```bash",
      "## not a heading",
      "```",
      "### Sub",
      "- Two",
      "## Troubleshooting",
      "Fix it.",
    ].join("\n");
    expect(bodySection(markdown, "features")).toBe(
      ["- One", "```bash", "## not a heading", "```", "### Sub", "- Two"].join(
        "\n",
      ),
    );
    expect(bodySection(markdown, "Use Cases")).toBe("");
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

  it("splits a group heading into its **Problem:** labels", () => {
    const markdown = [
      "### Common Web Interface Issues",
      "",
      "**Agent Not Starting:**",
      "",
      "1. Verify GitHub repository access granted",
      "2. Check browser console for errors (F12)",
      "",
      '**Task Stuck in "Queued":**',
      "",
      "1. Check task dependencies - waiting for another task?",
    ].join("\n");
    expect(troubleshootingPairs(markdown)).toEqual([
      {
        problem: "Agent Not Starting",
        fix: "Verify GitHub repository access granted; Check browser console for errors (F12)",
      },
      {
        problem: 'Task Stuck in "Queued"',
        fix: "Check task dependencies - waiting for another task?",
      },
    ]);
  });
});

describe("faqToolNames", () => {
  const rows = (...lines: string[]) =>
    [lines[0], lines[0].replace(/[^|]+/g, "---"), ...lines.slice(1)].join("\n");

  it("reads the tool column of a table, wherever it is", () => {
    const first = rows(
      "| Tool | Inputs |",
      "| `list_calls` / `get_call` | `call_id` |",
      "| **`make_call`** | - |",
      "| Not code | `other` |",
    );
    const names = ["list_calls", "get_call", "make_call"];
    expect(faqToolNames(body(["Tools (40+)", first]))).toEqual(names);
    expect(faqToolNames(body(["Tool Scope", first]))).toEqual(names);
    const second = rows(
      "| Tool Area | Example Tools | Purpose |",
      "| `billing` | `get_invoice`, `list_invoices` | Read `invoice` data |",
    );
    expect(faqToolNames(body(["Tools", second]))).toEqual([
      "get_invoice",
      "list_invoices",
    ]);
    for (const header of ["Tool area | Count", "Required tools | Why"]) {
      const none = rows(`| ${header} |`, "| `docker` | `3` |");
      expect(faqToolNames(body(["Tools", none])), header).toEqual([]);
    }
  });

  it("reads subsections named after a tool, not the parameters they list", () => {
    const markdown = [
      "### `qdrant-find`",
      "- `query`: search text",
      rows("| Tool | Type |", "| `limit` | number |"),
      "### `qdrant-store`",
      "- `metadata`: optional",
      "### plain_name",
      "- `parameter`: text",
      "### GetUser",
      "- `user_id`: number",
    ].join("\n\n");
    expect(faqToolNames(body(["Tools", markdown]))).toEqual([
      "qdrant-find",
      "qdrant-store",
    ]);
  });

  it("reads lists that open with the name or its call, also in groups", () => {
    const markdown = [
      "- `get_status`: read `project` state\n- Ask first",
      "```\n- `in_code`\n```",
      "### Admin",
      "1. `add_user`, `drop_user` and `list_users`\n2. `open_pdf(path, pages=10)`\n3. `claude mcp list`",
    ].join("\n\n");
    expect(faqToolNames(body(["Available Tools", markdown]))).toEqual([
      "get_status",
      "add_user",
      "drop_user",
      "list_users",
      "open_pdf",
    ]);
  });

  it("ignores filter tags, modes, requirements and problem headings", () => {
    for (const title of [
      "Tool Scope",
      "Tool Modes",
      "Required Tools",
      "Tools fail to load",
    ]) {
      expect(faqToolNames(body([title, "- `alerting`\n- `full`"]))).toEqual([]);
    }
    expect(faqToolNames("")).toEqual([]);
  });
});

describe("buildEntryFaq", () => {
  const command =
    "claude mcp add filesystem -- npx -y @modelcontextprotocol/server-filesystem";
  const mcp = entry({
    installCommand: command,
    estimatedSetupTime: "5 minutes",
    body: body(
      ["Overview", "Intro paragraph."],
      [
        "Use Cases",
        "- Let Claude edit project files\n- Search a directory tree",
      ],
      [
        "Features",
        "- Read and write files\n- Move files and create directories",
      ],
      [
        "Troubleshooting",
        "### Access denied outside allowed directories\n\nAdd the directory to the server arguments, then restart the client.",
      ],
    ),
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

  it("names the tools an MCP entry lists, as many as fit the answer", () => {
    const question = "What tools does Filesystem MCP Server provide?";
    const toolsAnswer = (count: number, over: Partial<EntryFaqSource> = {}) => {
      const list = Array.from({ length: count }, (_, i) => `- \`tool_${i}\``);
      const pairs = buildEntryFaq({
        ...mcp,
        body: `${mcp.body}\n\n${body(["Tools", list.join("\n")])}`,
        ...over,
      });
      return pairs.map((pair) => pair.q).indexOf(question) === 2
        ? pairs[2].a
        : undefined;
    };
    expect(toolsAnswer(2)).toBe("Tools include: tool_0, tool_1.");
    const long = toolsAnswer(99) ?? "";
    expect(long.length).toBeGreaterThan(300);
    expect(long.length).toBeLessThanOrEqual(320);
    expect(long).toMatch(/, tool_\d+\.$/);
    expect(toolsAnswer(0)).toBeUndefined();
    expect(toolsAnswer(2, { category: "skills" })).toBeUndefined();
  });

  it("states a license only for a server that runs locally", () => {
    const licenseAnswer = (over: Partial<EntryFaqSource>) =>
      buildEntryFaq({
        ...mcp,
        configSnippet: '{ "command": "npx", "args": ["-y", "server"] }',
        repoStats: { license: "MIT" },
        ...over,
      }).find((pair) => pair.q.startsWith("What license"));
    expect(licenseAnswer({})).toEqual({
      q: "What license does Filesystem MCP Server use?",
      a: "The source repository listed for Filesystem MCP Server uses the MIT license, according to GitHub.",
    });
    expect(licenseAnswer({ repoStats: {} })).toBeUndefined();
    // A hosted server's repository can hold only its clients or docs.
    for (const configSnippet of [
      '{ "type": "http", "url": "https://example.com/mcp" }',
      '{ "command": "npx", "args": ["mcp-remote", "https://example.com/mcp"] }',
      "Ask the vendor for access.",
      undefined,
    ]) {
      expect(licenseAnswer({ configSnippet }), configSnippet).toBeUndefined();
    }
    // A hook can link the project it works on instead of its own code.
    expect(licenseAnswer({ category: "hooks" })).toBeUndefined();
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

  it("answers how to run a command from its command syntax", () => {
    // Normalization drops a command's slash installCommand once the command
    // file is the copy payload; the page shows the syntax instead.
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "/deploy-readiness - Deploy Readiness Command",
        commandSyntax: "/deploy-readiness [env]",
      }),
    );
    expect(pairs.map((pair) => pair.q)).toEqual([
      "What does /deploy-readiness do?",
      "How do I run /deploy-readiness?",
      "Who is the author of /deploy-readiness?",
    ]);
    expect(pairs[1]).toEqual({
      q: "How do I run /deploy-readiness?",
      a: "Invoke it with: /deploy-readiness [env]",
      command: "/deploy-readiness [env]",
    });
  });

  it("answers a plugin-installed command's install and run separately", () => {
    const install =
      "claude plugin marketplace add huytieu/decision-model-leaderboard && claude plugin install yolo-merge@decision-model-leaderboard";
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "/yolo - Pull Request Merge Risk Command for Claude Code",
        installCommand: install,
        commandSyntax: "/yolo [base-branch]",
      }),
    );
    expect(
      pairs
        .filter((pair) => pair.command)
        .map((pair) => [pair.q, pair.command]),
    ).toEqual([
      ["How do I install /yolo?", install],
      ["How do I run /yolo?", "/yolo [base-branch]"],
    ]);
  });

  it("answers prose install instructions as text, not as a command", () => {
    const backticked = buildEntryFaq(
      entry({
        installCommand:
          "Run `npx @agentset/mcp --ns <namespace-id>` with `AGENTSET_API_KEY` set.",
      }),
    ).find((pair) => pair.q.startsWith("How do I install"));
    expect(backticked).toEqual({
      q: "How do I install Filesystem MCP Server?",
      a: "Run npx @agentset/mcp --ns <namespace-id> with AGENTSET_API_KEY set.",
    });

    const sentence = buildEntryFaq(
      entry({
        installCommand:
          "Connect a client to https://example.com/mcp with <your-token> as the bearer token.",
      }),
    ).find((pair) => pair.q.startsWith("How do I install"));
    // Quoted as the page prints it: placeholders are text, not markup.
    expect(sentence).toEqual({
      q: "How do I install Filesystem MCP Server?",
      a: "Connect a client to https://example.com/mcp with <your-token> as the bearer token.",
    });
  });

  it("answers prose command syntax as text", () => {
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "/docs - Documentation Command",
        commandSyntax:
          "Create .claude/commands/docs.md, then run: /docs <file-or-topic>",
      }),
    );
    expect(pairs.find((pair) => pair.q.startsWith("How do I run"))).toEqual({
      q: "How do I run /docs?",
      a: "Create .claude/commands/docs.md, then run: /docs <file-or-topic>",
    });
  });

  it("asks about a command by its slash name and its author by the title", () => {
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "Restore Code and Chat in Claude Code with /rewind",
        commandSyntax: "/rewind",
      }),
    );
    expect(pairs.map((pair) => pair.q)).toEqual([
      "What does /rewind do?",
      "How do I run /rewind?",
      "Who is the author of Restore Code and Chat in Claude Code with /rewind?",
    ]);
    expect(pairs[1]).toEqual({
      q: "How do I run /rewind?",
      a: "Invoke it with: /rewind",
      command: "/rewind",
    });

    expect(
      buildEntryFaq(
        entry({
          category: "commands",
          title: "Git Smart Commit for Claude Code",
          commandSyntax: "/git-smart-commit [type] [message]",
        }),
      )[0]?.q,
    ).toBe("What does /git-smart-commit do?");
  });

  it("asks about a command without a slash command as a guide", () => {
    const pairs = buildEntryFaq(
      entry({
        category: "commands",
        title: "Configure MCP Servers in Claude Code",
        commandSyntax: "claude mcp add --transport http <name> <url>",
      }),
    );
    expect(pairs[0]?.q).toBe(
      "What does Configure MCP Servers in Claude Code cover?",
    );
    expect(pairs.some((pair) => pair.q.startsWith("How do I run"))).toBe(false);
  });

  it("answers a skill's install only when the command installs the skill", () => {
    const install = (installCommand: string) =>
      buildEntryFaq(
        entry({ category: "skills", title: "CSV Wrangler", installCommand }),
      ).find((pair) => pair.q.startsWith("How do I install"))?.command;
    // A skill that teaches pandas lists pandas; that installs the dependency.
    expect(install("pip install pandas")).toBeUndefined();
    expect(install("gh --version")).toBeUndefined();
    for (const command of [
      "npx skills add owner/repo --skill csv-wrangler",
      "/plugin install csv-wrangler@owner-tools",
      "curl -L https://heyclau.de/downloads/skills/csv-wrangler.zip -o csv-wrangler.zip",
    ]) {
      expect(install(command)).toBe(command);
    }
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
    const problems = ["A", "A", "B", "C", "D"]
      .map((name) => `### Error ${name}\n\nFix for ${name}.`)
      .join("\n\n");
    const pairs = buildEntryFaq(
      entry({ author: "", body: body(["Troubleshooting", problems]) }),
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
        body: body([
          "Troubleshooting",
          '### "Form action not being called"\n\nAdd a name to the form action.\n\n### Why does the build fail?\n\nPin the Node version.',
        ]),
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

describe("buildEntryFaq on the entries the page loaders build", () => {
  // The detail artifact the server and client loaders both read, normalized
  // the way they normalize it: detail artifacts carry the body but no parsed
  // sections, so answers must come from the body.
  const pageEntries = loadDirectoryEntries().flatMap((summary) => {
    const raw = normalizeEntryDetailPayload(
      readDataJson<Parameters<typeof normalizeEntryDetailPayload>[0]>(
        `entries/${summary.category}/${summary.slug}.json`,
      ),
    );
    return raw ? [buildEntry(raw as unknown as RegistryEntry)] : [];
  });
  const faqs = pageEntries.map((pageEntry) => ({
    pageEntry,
    pairs: buildEntryFaq(pageEntry),
  }));

  it("answers nearly every body section the page renders", () => {
    // The share of entries with a section that get its answer, so a parser
    // regression on any common section shape fails here.
    const FIXED =
      /^(?:What (?:is|does|tools|license|can I use|are the main features)|How do I (?:install|run)|Who is the author)\b/;
    const coverage = (heading: string, answers: (q: string) => boolean) => {
      const headed = faqs.filter(({ pageEntry }) =>
        new RegExp(`^##\\s+${heading}\\s*$`, "im").test(pageEntry.body ?? ""),
      );
      const answered = headed.filter(({ pairs }) =>
        pairs.some((pair) => answers(pair.q)),
      );
      expect(headed.length, heading).toBeGreaterThan(100);
      return answered.length / headed.length;
    };
    expect(
      coverage("Use Cases", (q) => q.startsWith("What can I use")),
    ).toBeGreaterThan(0.95);
    expect(
      coverage("Features", (q) => q.startsWith("What are the main features")),
    ).toBeGreaterThan(0.95);
    // Troubleshooting is often prose the parser leaves out on purpose.
    expect(coverage("Troubleshooting", (q) => !FIXED.test(q))).toBeGreaterThan(
      0.7,
    );
  });

  it("answers how to run each slash command from the syntax the page shows", () => {
    const commands = faqs.filter(({ pageEntry }) => {
      const syntax = pageEntry.commandSyntax?.trim() ?? "";
      return (
        pageEntry.category === "commands" &&
        syntax.startsWith("/") &&
        !syntax.includes("\n")
      );
    });
    expect(commands.length).toBeGreaterThan(30);
    for (const { pageEntry, pairs } of commands) {
      const run = pairs.find((pair) => pair.q.startsWith("How do I run"));
      expect(run?.command, pageEntry.slug).toBe(
        pageEntry.commandSyntax?.trim(),
      );
    }
  });

  it("names tools for each MCP entry with a Tool table, all shown in code on the page", () => {
    const answers = faqs.flatMap(({ pageEntry, pairs }) => {
      const answer = pairs.find((pair) => pair.q.startsWith("What tools"))?.a;
      return answer ? [{ pageEntry, answer }] : [];
    });
    const tabled = pageEntries.filter(
      (pageEntry) =>
        pageEntry.category === "mcp" &&
        /^\| Tool\s*\|/m.test(bodySection(pageEntry.body ?? "", "Tools")),
    );
    expect(tabled.length).toBeGreaterThan(10);
    const answered = new Set(answers.map(({ pageEntry }) => pageEntry));
    expect(tabled.filter((pageEntry) => !answered.has(pageEntry))).toEqual([]);
    for (const { pageEntry, answer } of answers) {
      const names = answer.replace(/^Tools include: |\.$/g, "").split(", ");
      for (const name of names) {
        // As a name or as a call with its arguments.
        const inCode = [`\`${name}\``, `\`${name}(`].some((code) =>
          pageEntry.body?.includes(code),
        );
        expect(inCode, `${pageEntry.slug}: ${name}`).toBe(true);
      }
    }
  });

  it("never sets prose as a command and keeps each command a suffix", () => {
    for (const { pageEntry, pairs } of faqs) {
      for (const pair of pairs) {
        expect(pair.q.endsWith("?"), pageEntry.slug).toBe(true);
        expect(pair.a.trim(), pageEntry.slug).not.toBe("");
        if (!pair.command) continue;
        expect(pair.a.endsWith(pair.command), pageEntry.slug).toBe(true);
        expect(pair.command, pageEntry.slug).not.toContain("`");
        expect(pair.command, pageEntry.slug).not.toMatch(/^[A-Z][a-z]+\s/);
      }
    }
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
