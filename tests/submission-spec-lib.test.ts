import fs from "node:fs";

import { describe, expect, it } from "vitest";
import { parseSubmissionPrBody } from "@heyclaude/registry/submission";

import type { Category } from "@/types/registry";

import {
  SUBMISSION_SPEC,
  buildSubmissionPacket,
  linkedDraft,
  noteLimits,
  preflight,
  slugify,
  submissionFields,
  type SubmissionDrafts,
} from "@/lib/submission-spec-lib";
import { buildSubmissionUrlsFromSpec } from "../packages/mcp/src/submissions.js";

const RISK_BEARING_CATEGORIES: Category[] = [
  "mcp",
  "skills",
  "hooks",
  "commands",
  "statuslines",
];

const NON_RISK_CATEGORIES: Category[] = [
  "agents",
  "rules",
  "guides",
  "collections",
];

function baseCommonFields(overrides: Record<string, string> = {}) {
  return {
    name: "Example Entry",
    slug: "example-entry",
    description:
      "A useful registry submission used to exercise preflight validation in the HeyClaude submit flow.",
    card_description: "Short browse-card preview for the example submission.",
    github_url: "https://github.com/example/repo",
    ...overrides,
  };
}

function validMcpFields(overrides: Record<string, string> = {}) {
  return {
    ...baseCommonFields({ slug: "example-mcp" }),
    install_command: "npx -y @example/mcp",
    config_snippet:
      '{"mcpServers":{"example":{"command":"npx","args":["-y","@example/mcp"]}}}',
    usage_snippet: "Add the server to your MCP client config.",
    safety_notes: "Review install scripts before running.",
    privacy_notes: "May send prompts to configured APIs.",
    ...overrides,
  };
}

function validAgentsFields(overrides: Record<string, string> = {}) {
  return {
    ...baseCommonFields({ slug: "example-agent" }),
    full_copyable_content: "You are a helpful coding agent.",
    ...overrides,
  };
}

function validSkillsFields(overrides: Record<string, string> = {}) {
  return {
    ...baseCommonFields({ slug: "example-skill" }),
    usage_snippet: "Install the skill package into your client directory.",
    skill_type: "general",
    skill_level: "advanced",
    verification_status: "validated",
    full_copyable_content: "---\nname: Example\n---\n",
    safety_notes: "Review scripts before installing.",
    privacy_notes: "No third-party telemetry in the sample package.",
    ...overrides,
  };
}

function fieldsForRiskCategory(category: Category): Record<string, string> {
  switch (category) {
    case "mcp":
      return validMcpFields();
    case "skills":
      return validSkillsFields();
    case "hooks":
      return {
        ...baseCommonFields({ slug: "example-hook" }),
        trigger: "PreToolUse",
        usage_snippet: "Attach to PreToolUse lifecycle.",
        full_copyable_content: "hook script",
        safety_notes: "Review hook actions.",
        privacy_notes: "Runs locally.",
      };
    case "commands":
      return {
        ...baseCommonFields({ slug: "example-command" }),
        command_syntax: "/example <path>",
        usage_snippet: "Run in Claude Code.",
        full_copyable_content: "slash command body",
        safety_notes: "May modify files.",
        privacy_notes: "Runs locally.",
      };
    case "statuslines":
      return {
        ...baseCommonFields({ slug: "example-statusline" }),
        script_language: "bash",
        full_copyable_content: "statusline script",
        safety_notes: "Runs shell commands.",
        privacy_notes: "Reads local git state.",
      };
    default:
      return baseCommonFields();
  }
}

describe("submission-spec-lib slugify", () => {
  it("suggests the whole name as it is typed, leaving explicit edits alone", () => {
    const name = "Sample Example Connector";
    for (let i = 1; i <= name.length; i++) {
      const part = name.slice(0, i);
      expect(submissionFields("mcp", { mcp: { name: part } }).slug).toBe(
        slugify(part),
      );
    }
    const edited = { mcp: { name, slug: "chosen-name" } };
    expect(submissionFields("mcp", edited).slug).toBe("chosen-name");
    expect(submissionFields("mcp", { mcp: { name, slug: "" } }).slug).toBe("");
  });

  it("restores only the chosen category's own draft", () => {
    const drafts: SubmissionDrafts = {
      mcp: { name: "One", privacy_notes: "Remote requests." },
      agents: { name: "Two", full_copyable_content: "Agent prompt." },
    };
    expect(submissionFields("mcp", drafts)).toEqual({
      ...drafts.mcp,
      slug: "one",
    });
    expect(submissionFields("agents", drafts)).toEqual({
      ...drafts.agents,
      slug: "two",
    });
    expect(submissionFields("mcp", drafts)).toEqual({
      ...drafts.mcp,
      slug: "one",
    });
    expect(submissionFields("", drafts)).toEqual({ slug: "" });
    expect(submissionFields("guides", drafts)).toEqual({ slug: "" });
  });
  it("normalizes titles into lowercase kebab-case slugs", () => {
    expect(slugify("Claude's Helpful MCP!")).toBe("claudes-helpful-mcp");
    expect(slugify('  Foo   "Bar"  ')).toBe("foo-bar");
    expect(slugify("")).toBe("");
  });
});

describe("submission-spec-lib linkedDraft", () => {
  it("reads the draft from the link that the connector gives out", () => {
    const fields = {
      ...validMcpFields({ name: "Example & Söhne #1", slug: "example" }),
      description: "One line.\n\nAnother one, 100% + more.",
      tags: "mcp, demo",
      verification_steps: "It listed three tasks.",
    };
    const spec = JSON.parse(
      fs.readFileSync("apps/web/public/data/submission-spec.json", "utf8"),
    );
    const { submitUrl } = buildSubmissionUrlsFromSpec(spec, {
      fields: { ...fields, category: "mcp" },
    });
    const url = new URL(submitUrl);
    // What stands behind the # stays in the browser.
    expect(url.search).toBe("");
    expect(linkedDraft(url)).toEqual({ category: "mcp", fields });
    // As the connector wrote it before.
    expect(linkedDraft({ hash: "", search: `?${url.hash.slice(1)}` })).toEqual({
      category: "mcp",
      fields,
    });
  });

  it("takes only a category and fields that the form has", () => {
    const linked = (hash: string) =>
      linkedDraft({ hash, search: "?utm_source=x" });
    for (const hash of [
      "",
      "#guide",
      "#category=nope&name=A",
      "#category=toString",
      "#category=tools&name=A",
    ])
      expect(linked(hash), hash).toBeNull();
    expect(
      linked("#category=rules&name=My+Rule&slug=my-rule&x=1&author=+"),
    ).toEqual({
      category: "rules",
      fields: { name: "My Rule" },
    });
    // Nobody sees a second line in a field of one line.
    expect(
      linked(
        "#category=rules&author=Jane%0A%0A%23%23%23+Category&description=A%0AB",
      ),
    ).toEqual({
      category: "rules",
      fields: { author: "Jane ### Category", description: "A\nB" },
    });
  });
});

describe("submission-spec-lib SUBMISSION_SPEC", () => {
  it("defines every registry category with core metadata", () => {
    const categories = Object.keys(SUBMISSION_SPEC).sort();
    expect(categories).toEqual(
      [
        "agents",
        "collections",
        "commands",
        "guides",
        "hooks",
        "mcp",
        "plugins",
        "rules",
        "skills",
        "statuslines",
        "tools",
      ].sort(),
    );

    for (const category of categories as Category[]) {
      const spec = SUBMISSION_SPEC[category];
      expect(spec.category).toBe(category);
      expect(spec.blurb.length).toBeGreaterThan(10);
      expect(spec.fields.map((field) => field.key)).toEqual(
        expect.arrayContaining([
          "name",
          "slug",
          "description",
          "card_description",
        ]),
      );
    }
  });

  it("marks risk-bearing categories and exposes safety or privacy examples", () => {
    for (const category of RISK_BEARING_CATEGORIES) {
      const spec = SUBMISSION_SPEC[category];
      expect(spec.riskBearing).toBe(true);
      expect(spec.exampleSafety?.length).toBeGreaterThan(0);
      expect(spec.examplePrivacy?.length).toBeGreaterThan(0);
    }

    for (const category of NON_RISK_CATEGORIES) {
      expect(SUBMISSION_SPEC[category].riskBearing).toBe(false);
    }
  });

  it("routes commercial tools through a web-only maintainer lane", () => {
    expect(SUBMISSION_SPEC.tools.webOnly).toBe(true);
    expect(
      SUBMISSION_SPEC.tools.fields.map((field) => field.key),
    ).not.toContain("full_copyable_content");
  });

  it("includes category-specific required fields", () => {
    expect(
      SUBMISSION_SPEC.mcp.fields.find(
        (field) => field.key === "install_command",
      )?.required,
    ).toBe(true);
    expect(
      SUBMISSION_SPEC.skills.fields.find((field) => field.key === "skill_type")
        ?.options,
    ).toEqual(["general", "capability-pack"]);
    expect(
      SUBMISSION_SPEC.hooks.fields.find((field) => field.key === "trigger")
        ?.options,
    ).toContain("PreToolUse");
    expect(
      SUBMISSION_SPEC.commands.fields.find(
        (field) => field.key === "command_syntax",
      )?.required,
    ).toBe(true);
    expect(
      SUBMISSION_SPEC.guides.fields.find(
        (field) => field.key === "guide_content",
      )?.required,
    ).toBe(true);
    expect(
      SUBMISSION_SPEC.collections.fields.find((field) => field.key === "items")
        ?.required,
    ).toBe(true);
  });
});

describe("submission-spec-lib preflight", () => {
  it("blocks submissions without a category", () => {
    expect(preflight("", {})).toEqual([
      { kind: "blocker", message: "Pick a category." },
    ]);
  });

  it("warns when a web-only category is selected", () => {
    expect(
      preflight("tools", { github_url: "https://example.com" }),
    ).toContainEqual({
      kind: "warning",
      message:
        "This category needs maintainer routing before website import is enabled.",
    });
  });

  it("flags invalid slugs and non-HTTPS source URLs for MCP submissions", () => {
    expect(
      preflight("mcp", {
        title: "Example",
        slug: "Bad Slug",
        github_url: "http://example.com/repo",
      }).map((issue) => issue.message),
    ).toEqual(
      expect.arrayContaining([
        "Slug must be lowercase kebab-case.",
        "github url must be HTTPS.",
        "Safety notes are required for this category.",
        "Privacy notes are required for this category.",
      ]),
    );
  });

  it("requires HTTPS docs and download URLs when present", () => {
    const issues = preflight("skills", {
      ...validSkillsFields(),
      docs_url: "http://docs.example.com",
      download_url: "ftp://files.example.com/pkg.zip",
    }).map((issue) => issue.message);

    expect(issues).toEqual(
      expect.arrayContaining([
        "docs url must be HTTPS.",
        "download url must be HTTPS.",
      ]),
    );
  });

  it("requires at least one source or docs URL", () => {
    const issues = preflight(
      "agents",
      validAgentsFields({
        github_url: "",
        docs_url: "",
      }),
    ).map((issue) => issue.message);

    expect(issues).toContain("Add at least one source or docs URL.");
  });

  it("requires safety and privacy notes for risk-bearing categories", () => {
    for (const category of RISK_BEARING_CATEGORIES) {
      const fields = { ...fieldsForRiskCategory(category) };
      delete fields.safety_notes;
      delete fields.privacy_notes;

      const messages = preflight(category, fields).map(
        (issue) => issue.message,
      );
      expect(messages).toEqual(
        expect.arrayContaining([
          "Safety notes are required for this category.",
          "Privacy notes are required for this category.",
        ]),
      );
    }
  });

  it("reports missing required fields by label", () => {
    const issues = preflight("mcp", {
      slug: "example-mcp",
      github_url: "https://github.com/example/mcp",
      safety_notes: "Review scripts.",
      privacy_notes: "No telemetry.",
    }).map((issue) => issue.message);

    expect(issues).toEqual(
      expect.arrayContaining([
        "Missing required field: Name",
        "Missing required field: Description",
        "Missing required field: Card description",
        "Missing required field: Install command",
        "Missing required field: Usage snippet",
      ]),
    );
  });

  it("accepts a complete MCP payload without blockers", () => {
    const issues = preflight("mcp", validMcpFields());
    expect(issues.filter((issue) => issue.kind === "blocker")).toEqual([]);
  });

  it("accepts a complete agents payload without blockers", () => {
    const issues = preflight("agents", validAgentsFields());
    expect(issues.filter((issue) => issue.kind === "blocker")).toEqual([]);
  });

  it("accepts docs_url as the sole source URL", () => {
    const issues = preflight(
      "agents",
      validAgentsFields({
        github_url: "",
        docs_url: "https://docs.example.com/agents/example",
      }),
    );

    expect(issues.map((issue) => issue.message)).not.toContain(
      "Add at least one source or docs URL.",
    );
  });

  it("allows blank optional URLs", () => {
    const issues = preflight(
      "agents",
      validAgentsFields({
        docs_url: "",
        download_url: "",
      }),
    ).map((issue) => issue.message);

    expect(issues).not.toContain("docs url must be HTTPS.");
    expect(issues).not.toContain("download url must be HTTPS.");
  });
});

describe("submission-spec-lib buildSubmissionPacket", () => {
  it.each([...RISK_BEARING_CATEGORIES, ...NON_RISK_CATEGORIES])(
    "keeps every %s form field under a heading the PR parser understands",
    (category) => {
      const fields = Object.fromEntries(
        SUBMISSION_SPEC[category].fields.map(({ key }) => [
          key,
          key === "slug" ? "example" : `Value for ${key}`,
        ]),
      );
      const packet = buildSubmissionPacket(category, fields);
      expect(parseSubmissionPrBody(packet)).toMatchObject({
        category,
        ...fields,
      });
    },
  );

  it("keeps the review evidence, category and notes in a copyable manual draft", () => {
    const fields = validMcpFields({
      verification_steps:
        "Asked for all tasks in a test workspace.\nReceived three tasks.",
      affiliation: "Project maintainer",
      config_snippet: "{}",
    });
    const packet = buildSubmissionPacket("mcp", {
      ...fields,
      guide_content: "Different draft",
      unlisted: "Unrelated input",
    });
    expect(parseSubmissionPrBody(packet)).toMatchObject({
      category: "mcp",
      ...fields,
    });
    expect(packet).not.toContain("Different draft");
    expect(packet).not.toContain("Unrelated input");
  });
  it("renders labeled markdown sections for populated fields", () => {
    const packet = buildSubmissionPacket("mcp", {
      name: "Example MCP",
      slug: "example-mcp",
      github_url: "https://github.com/example/mcp",
      usage_snippet: "Configure the MCP client with the install command.",
    });

    expect(packet).toContain("### Name");
    expect(packet).toContain("Example MCP");
    expect(packet).toContain("### GitHub URL");
    expect(packet).toContain("https://github.com/example/mcp");
    expect(packet).toContain("### Usage snippet");
  });

  it("omits empty optional fields from the packet", () => {
    const packet = buildSubmissionPacket("agents", {
      name: "Example Agent",
      slug: "example-agent",
      description: "Agent description.",
      card_description: "Card preview.",
      full_copyable_content: "System prompt body.",
      docs_url: "",
      author: "",
    });

    expect(packet).not.toContain("### Docs URL");
    expect(packet).not.toContain("### Author or organization");
    expect(packet).toContain("### Full copyable content");
  });

  it("falls back to common fields when category is empty", () => {
    const packet = buildSubmissionPacket("", {
      name: "Untyped Entry",
      slug: "untyped-entry",
    });

    expect(packet).toContain("### Name");
    expect(packet).toContain("Untyped Entry");
    expect(packet).not.toContain("### Install command");
  });

  it("checks capability pack requirements and preserves the verified date in a manual draft", () => {
    const incomplete = validSkillsFields({
      install_command: "npx skills add example/skills --skill example",
      skill_type: "capability-pack",
    });
    expect(
      preflight("skills", incomplete).filter((i) => i.kind === "blocker"),
    ).toHaveLength(3);
    const complete = {
      ...incomplete,
      skill_level: "expert",
      verified_at: "2026-07-26",
      retrieval_sources: "https://example.com/docs",
    };
    expect(
      preflight("skills", complete).filter((i) => i.kind === "blocker"),
    ).toEqual([]);
    expect(
      parseSubmissionPrBody(buildSubmissionPacket("skills", complete)),
    ).toMatchObject({
      verified_at: complete.verified_at,
      skill_level: "expert",
      skill_type: "capability-pack",
    });
  });

  it("includes skills-specific metadata fields when provided", () => {
    const packet = buildSubmissionPacket("skills", {
      ...validSkillsFields(),
      retrieval_sources: "https://docs.example.com/skills/example",
      tested_platforms: "Claude, Cursor",
    });

    expect(packet).toContain("### Skill type");
    expect(packet).toContain("general");
    expect(packet).toContain("### Retrieval sources");
    expect(packet).toContain("https://docs.example.com/skills/example");
    expect(packet).toContain("### Tested platforms");
    expect(packet).toContain("Claude, Cursor");
  });

  it("preserves multiline code and textarea values", () => {
    const packet = buildSubmissionPacket("commands", {
      ...baseCommonFields({ slug: "refactor-command" }),
      command_syntax: "/refactor <path>",
      usage_snippet: "Run inside Claude Code:\n/refactor src/",
      full_copyable_content: "Command body\nwith multiple lines",
      safety_notes: "May modify files.",
      privacy_notes: "Runs locally.",
    });

    expect(packet).toContain("/refactor <path>");
    expect(packet).toContain("Run inside Claude Code:\n/refactor src/");
    expect(packet).toContain("Command body\nwith multiple lines");
  });
});

describe("submission guidance", () => {
  it("counts normalized notes without splitting commas", () => {
    expect(noteLimits("  One, two  \r\n\n three ")).toEqual({
      lengths: [8, 5],
      tooLong: false,
      tooMany: false,
    });
    expect(noteLimits("_No response_").lengths).toEqual([]);
    const max = Array(8).fill("a".repeat(320)).join("\n");
    expect(
      preflight(
        "mcp",
        validMcpFields({
          privacy_notes: max,
          description: "Requires a paid service account and usage credits.",
        }),
      ),
    ).toEqual([]);
    for (const notes of [max + "\nx", "b".repeat(321), "_No response_"]) {
      expect(
        preflight("mcp", validMcpFields({ safety_notes: notes })),
      ).toContainEqual(expect.objectContaining({ kind: "blocker" }));
    }
  });
  it("flags mismatched scoped package examples for review", () => {
    const check = (pkg: string) =>
      preflight(
        "mcp",
        validMcpFields({
          config_snippet: JSON.stringify({
            mcpServers: { example: { command: "npx", args: [pkg] } },
          }),
        }),
      );
    expect(check("@example/mcp@1.2.3")).toEqual([]);
    expect(check("@example/another")).toEqual([
      {
        kind: "warning",
        message: expect.stringContaining("different packages"),
      },
    ]);
  });
});
