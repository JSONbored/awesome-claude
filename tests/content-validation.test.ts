import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { validateEntry } from "@heyclaude/registry";

import { repoRoot } from "./helpers/registry-fixtures";

function makeTempContentRoot() {
  return fs.mkdtempSync(
    path.join(os.tmpdir(), "heyclaude-content-validation-"),
  );
}

function writeHookFixture(
  tmpDir: string,
  scriptBody: string,
  slug = "example-hook",
) {
  const hookDir = path.join(tmpDir, "content", "hooks");
  fs.mkdirSync(hookDir, { recursive: true });
  fs.writeFileSync(
    path.join(hookDir, "example-hook.mdx"),
    `---
title: Example Hook
slug: ${slug}
category: hooks
description: Example hook used by validation tests.
cardDescription: Example hook used by validation tests.
scriptLanguage: bash
scriptBody: |-
${scriptBody
  .split("\n")
  .map((line) => `  ${line}`)
  .join("\n")}
---

Example hook body.
`,
    "utf8",
  );
}

function runContentValidation(tmpDir: string, category = "hooks") {
  return execFileSync(
    process.execPath,
    [
      path.join(repoRoot, "scripts/validate-content.mjs"),
      "--category",
      category,
    ],
    {
      cwd: tmpDir,
      encoding: "utf8",
      stdio: "pipe",
    },
  );
}

describe("content validation", () => {
  it("checks that a skill can install from its page", () => {
    const tmpDir = makeTempContentRoot();
    const skillsDir = path.join(tmpDir, "content", "skills");
    fs.mkdirSync(skillsDir, { recursive: true });
    const validate = (body: string, slug = "example-skill") => {
      fs.writeFileSync(
        path.join(skillsDir, `${slug}.mdx`),
        `---
title: Example Skill
slug: "${slug}"
category: skills
description: Example skill used by validation tests.
cardDescription: Example skill used by validation tests.
installable: true
installCommand: npx skills add https://heyclau.de/entry/skills/${slug}
---

${body}
`,
        "utf8",
      );
      return runContentValidation(tmpDir, "skills");
    };
    const instructions = `## Core Workflow\n\n${"Check the diff first. ".repeat(50)}`;
    expect(() => validate("See the project's own page.")).toThrow(
      "needs its instructions there",
    );
    expect(() =>
      validate(`${instructions}\n\nRun \`npx skills@latest add owner/repo\`.`),
    ).toThrow("with another command (npx skills@latest add owner/repo");
    expect(
      validate(`${instructions}\n\nOther skills add optional files.`),
    ).toContain("Content validation passed.");
    // YAML reads this name as a number, which other clients refuse.
    expect(() => validate(instructions, "2048")).toThrow(
      "SKILL.md is named 2048",
    );
  });

  it("reads the configs in the text of an MCP listing", () => {
    const tmpDir = makeTempContentRoot();
    const mcpDir = path.join(tmpDir, "content", "mcp");
    fs.mkdirSync(mcpDir, { recursive: true });
    const validate = (config: unknown) => {
      fs.writeFileSync(
        path.join(mcpDir, "example-server.mdx"),
        `---
title: Example Server
slug: example-server
category: mcp
description: Example server used by validation tests.
cardDescription: Example server used by validation tests.
installCommand: claude mcp add --transport http example https://example.com/mcp
---

## Installation

\`\`\`json
${JSON.stringify(config, null, 2)}
\`\`\`
`,
        "utf8",
      );
      return runContentValidation(tmpDir, "mcp");
    };
    const url = "https://example.com/mcp";
    expect(() => validate({ mcpServers: { example: { url } } })).toThrow(
      'mcp/example-server.mdx: a JSON block of the page: server "example" has a url but no type',
    );
    expect(
      validate({ mcpServers: { example: { type: "http", url } } }),
    ).toContain("Content validation passed.");
  });

  it("refuses a slug that differs from the file name", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(tmpDir, "echo ok", "other-hook");
    expect(() => runContentValidation(tmpDir)).toThrow(
      'slug must match the file name (slug="other-hook")',
    );
  });

  it("refuses a skill whose hosted package is missing", () => {
    const tmpDir = makeTempContentRoot();
    const skillsDir = path.join(tmpDir, "content", "skills");
    fs.mkdirSync(skillsDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillsDir, "example-skill.mdx"),
      `---
title: Example Skill
slug: example-skill
category: skills
description: Example skill used by validation tests.
cardDescription: Example skill used by validation tests.
downloadUrl: /downloads/skills/example-skill.zip
packageVerified: true
---

Example skill body.
`,
      "utf8",
    );
    expect(() => runContentValidation(tmpDir, "skills")).toThrow(
      "the package it offers is missing (content/skills/example-skill/SKILL.md)",
    );

    fs.mkdirSync(path.join(skillsDir, "example-skill"));
    fs.writeFileSync(
      path.join(skillsDir, "example-skill/SKILL.md"),
      "---\nname: example-skill\ndescription: Example.\n---\n",
      "utf8",
    );
    expect(runContentValidation(tmpDir, "skills")).toContain(
      "Content validation passed.",
    );
  });

  it("rejects extension-like slugs and unsafe contributor URL schemes", () => {
    const result = validateEntry("agents", {
      title: "Unsafe Agent",
      slug: "unsafe.svg",
      category: "agents",
      description: "Fixture for content validation security checks.",
      author: "tester",
      dateAdded: "2026-06-11",
      documentationUrl: "javascript:alert(1)",
      repoUrl: "https://github.com/example/unsafe-agent",
      sourceUrls: ["https://example.com/source", "data:text/html,owned"],
    });

    expect(result.semanticErrors).toEqual(
      expect.arrayContaining([
        "slug must contain only lowercase letters, numbers, and single hyphens",
        "documentationUrl must use http or https",
        "sourceUrls must use http or https",
      ]),
    );
  });

  it("allows normal content slugs and http or https contributor URLs", () => {
    const result = validateEntry("agents", {
      title: "Safe Agent",
      slug: "safe-agent",
      category: "agents",
      description: "Fixture for content validation security checks.",
      author: "tester",
      dateAdded: "2026-06-11",
      documentationUrl: "http://example.com/docs",
      repoUrl: "https://github.com/example/safe-agent",
      sourceUrls: ["https://example.com/source"],
    });

    expect(result.semanticErrors).not.toEqual(
      expect.arrayContaining([
        "slug must use lowercase letters, numbers, and hyphens only",
        "documentationUrl must use http or https",
        "sourceUrls must use http or https",
      ]),
    );
  });
  it("rejects hook scriptBody values that are not valid bash", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      [
        "#!/bin/bash",
        "printf '%s' \"$ACCUMULATED\" | python3 -c '",
        'print("the user\'s dashboard")',
        "'",
      ].join("\n"),
    );

    expect(() => runContentValidation(tmpDir)).toThrow(
      /scriptBody failed bash syntax check/,
    );
  });

  it("rejects content slugs that can escape artifact paths", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      ["#!/bin/bash", 'printf "%s\n" "safe hook"'].join("\n"),
      "../../../../outside-artifact",
    );

    expect(() => runContentValidation(tmpDir)).toThrow(
      /slug must contain only lowercase letters, numbers, and single hyphens/,
    );
  });

  it("accepts hook scriptBody values that are valid bash", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      [
        "#!/bin/bash",
        "printf '%s' \"$ACCUMULATED\" | python3 -c '",
        'print("the user dashboard")',
        "'",
      ].join("\n"),
    );

    expect(runContentValidation(tmpDir)).toContain(
      "Content validation passed.",
    );
  });

  it("rejects duplicate top-level frontmatter keys with YAML-safe key syntax", () => {
    const tmpDir = makeTempContentRoot();
    try {
      const hookDir = path.join(tmpDir, "content", "hooks");
      fs.mkdirSync(hookDir, { recursive: true });
      fs.writeFileSync(
        path.join(hookDir, "duplicate-keys.mdx"),
        `---
title: Duplicate Keys
slug: duplicate-keys
category: hooks
description: Example hook used by validation tests.
cardDescription: Example hook used by validation tests.
scriptLanguage: bash
build-status: stable
"build-status": broken
scriptBody: |-
  #!/bin/bash
  printf "%s\\n" "safe hook"
---

Example hook body.
`,
        "utf8",
      );

      expect(() => runContentValidation(tmpDir)).toThrow(
        /duplicate frontmatter keys -> build-status/,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("does not treat top-level YAML sequence URLs as duplicate keys", () => {
    const tmpDir = makeTempContentRoot();
    try {
      const hookDir = path.join(tmpDir, "content", "hooks");
      fs.mkdirSync(hookDir, { recursive: true });
      fs.writeFileSync(
        path.join(hookDir, "url-list.mdx"),
        `---
title: URL List
slug: url-list
category: hooks
description: Example hook used by validation tests.
cardDescription: Example hook used by validation tests.
scriptLanguage: bash
sourceUrls:
- https://example.com/docs
- https://example.com/source
scriptBody: |-
  #!/bin/bash
  printf "%s\\n" "safe hook"
---

Example hook body.
`,
        "utf8",
      );

      expect(runContentValidation(tmpDir)).toContain(
        "Content validation passed.",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects predictable shared /tmp debug logs in hook script bodies", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      [
        "#!/bin/bash",
        'DEBUG_LOG="/tmp/claude-hook-debug.log"',
        'printf "%s\\n" "$CLAUDE_CODE_SESSION" >> "$DEBUG_LOG"',
      ].join("\n"),
    );

    expect(() => runContentValidation(tmpDir)).toThrow(
      /scriptBody uses predictable shared \/tmp debug log path -> \/tmp\/claude-hook-debug\.log/,
    );
  });

  it("accepts hook debug logs kept under a user-private directory", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      [
        "#!/bin/bash",
        'DEBUG_LOG_DIR="${HOME}/.claude/metrics"',
        'mkdir -p "$DEBUG_LOG_DIR"',
        'DEBUG_LOG="$DEBUG_LOG_DIR/hook-debug.log"',
        'printf "%s\\n" "$CLAUDE_CODE_SESSION" >> "$DEBUG_LOG"',
      ].join("\n"),
    );

    expect(runContentValidation(tmpDir)).toContain(
      "Content validation passed.",
    );
  });

  it("accepts hook debug logs with unpredictable temporary filenames", () => {
    const tmpDir = makeTempContentRoot();
    writeHookFixture(
      tmpDir,
      [
        "#!/bin/bash",
        'DEBUG_LOG="$(mktemp /tmp/claude-hook-debug.XXXXXX)"',
        "trap 'rm -f \"$DEBUG_LOG\"' EXIT",
        'printf "%s\\n" "debug event" >> "$DEBUG_LOG"',
      ].join("\n"),
    );

    expect(runContentValidation(tmpDir)).toContain(
      "Content validation passed.",
    );
  });
});
