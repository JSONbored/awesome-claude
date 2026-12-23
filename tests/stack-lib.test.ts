import { describe, expect, it } from "vitest";

import {
  STACK_CLIENTS,
  STACK_CLIENT_CATEGORIES,
  STACK_LIMIT,
  isStackClient,
  sanitizeStackName,
  splitStackByClient,
  stackAsksFirst,
  stackCategoryCounts,
  stackInstallCommand,
  stackPath,
} from "../apps/web/src/lib/stack-lib";
import {
  INSTALL_PLAN_CLIENTS,
  buildInstallPlan,
} from "../packages/registry/src/install-plan-lib.js";
import {
  INSTALL_CLIENTS,
  parseInstallArgs,
} from "../packages/mcp/src/install-lib.js";

const entry = (category: string, slug: string) => ({ category, slug });
const stack = [
  entry("mcp", "docs"),
  entry("agents", "review-agent"),
  entry("rules", "no-secrets"),
  entry("hooks", "lint"),
  entry("skills", "write-tests"),
];

describe("stack clients", () => {
  it("are the clients the install command and the plan builder know", () => {
    const ids = STACK_CLIENTS.map((client) => client.id);
    expect(ids).toEqual(INSTALL_PLAN_CLIENTS);
    expect(ids).toEqual(INSTALL_CLIENTS);
    expect(isStackClient("codex")).toBe(true);
    expect(isStackClient("emacs")).toBe(false);
    expect(isStackClient(undefined)).toBe(false);
  });

  it("list exactly the categories the plan builder can install for each", () => {
    const samples: Record<string, Record<string, unknown>> = {
      agents: { body: "You review diffs." },
      commands: { commandSyntax: "/ship-it", body: "Ship the branch." },
      rules: { copySnippet: "Never print a secret." },
      mcp: {
        configSnippet:
          '{"mcpServers":{"docs":{"type":"http","url":"https://example.com/mcp"}}}',
      },
      hooks: {
        slug: "lint",
        scriptBody: "#!/usr/bin/env bash\necho lint",
        configSnippet: JSON.stringify({
          hooks: {
            Stop: [
              {
                hooks: [
                  {
                    type: "command",
                    command: "${CLAUDE_PROJECT_DIR}/.claude/hooks/lint.sh",
                  },
                ],
              },
            ],
          },
        }),
      },
      statuslines: {
        slug: "git-line",
        scriptBody: "#!/usr/bin/env bash\necho main",
        configSnippet: JSON.stringify({
          statusLine: {
            type: "command",
            command: "$CLAUDE_PROJECT_DIR/.claude/statuslines/git-line.sh",
          },
        }),
      },
      skills: { body: "A skill." },
    };
    for (const client of STACK_CLIENTS) {
      const supported = Object.keys(samples).filter(
        (category) =>
          buildInstallPlan(
            { category, slug: "sample", ...samples[category] },
            client.id,
          ).supported,
      );
      expect([...STACK_CLIENT_CATEGORIES[client.id]].sort()).toEqual(
        supported.sort(),
      );
    }
  });
});

describe("sanitizeStackName", () => {
  it("keeps plain names and removes markup, links and control characters", () => {
    expect(sanitizeStackName("  Data   team's stack  ")).toBe(
      "Data team's stack",
    );
    expect(sanitizeStackName("Équipe données 2")).toBe("Équipe données 2");
    expect(sanitizeStackName('<script>alert("x")</script>')).toBe(
      "script alert x script",
    );
    expect(sanitizeStackName("visit https://evil.example/now")).toBe(
      "visit https evil.example now",
    );
    expect(sanitizeStackName("a\u0000b\nc")).toBe("a b c");
    expect(sanitizeStackName(undefined)).toBe("");
    expect(sanitizeStackName(42)).toBe("42");
    expect(sanitizeStackName("x".repeat(80))).toHaveLength(48);
    expect(sanitizeStackName(`${"x".repeat(47)} y`)).toBe("x".repeat(47));
  });
});

describe("splitStackByClient and stackInstallCommand", () => {
  it("separates what a client can install from what stays manual", () => {
    expect(splitStackByClient(stack, "claude-code")).toEqual({
      installable: [stack[0], stack[1], stack[2], stack[3]],
      manual: [stack[4]],
    });
    expect(splitStackByClient(stack, "gemini")).toEqual({
      installable: [stack[0]],
      manual: [stack[1], stack[2], stack[3], stack[4]],
    });
    // A server can name the apps that it supports.
    const server = { ...stack[0], platforms: ["claude-code", "codex"] };
    expect(splitStackByClient([server], "codex").installable).toEqual([server]);
    expect(splitStackByClient([server], "cursor").manual).toEqual([server]);
    expect(stackInstallCommand([server], "cursor")).toBe("");
  });

  it("builds a command the install command accepts", () => {
    const command = stackInstallCommand(stack, "claude-code");
    expect(command).toBe(
      "npx -y @heyclaude/mcp install mcp/docs,agents/review-agent,rules/no-secrets,hooks/lint --write",
    );
    expect(stackInstallCommand(stack, "cursor")).toBe(
      "npx -y @heyclaude/mcp install mcp/docs,rules/no-secrets --client cursor --write",
    );
    const argv = stackInstallCommand(stack, "cursor").split(" ").slice(4);
    expect(parseInstallArgs(argv)).toMatchObject({
      entries: ["mcp/docs", "rules/no-secrets"],
      client: "cursor",
      write: true,
    });
    expect(stackInstallCommand([entry("hooks", "lint")], "codex")).toBe("");
    expect(stackInstallCommand([], "codex")).toBe("");
  });

  it("says when a command writes a script and so asks first", () => {
    expect(stackAsksFirst(stack, "claude-code")).toBe(true);
    expect(stackAsksFirst(stack, "cursor")).toBe(false);
    expect(
      stackAsksFirst([entry("statuslines", "git-line")], "claude-code"),
    ).toBe(true);
    expect(stackAsksFirst(stack.slice(0, 3), "claude-code")).toBe(false);
    expect(stackAsksFirst([], "claude-code")).toBe(false);
  });
});

describe("stackPath", () => {
  it("builds a readable link and caps its length", () => {
    expect(stackPath([])).toBe("/stack");
    expect(stackPath(stack.slice(0, 2))).toBe(
      "/stack?ids=mcp/docs,agents/review-agent",
    );
    expect(stackPath(stack.slice(0, 1), " Data <b>team</b> ")).toBe(
      "/stack?ids=mcp/docs&name=Data+b+team+b",
    );
    expect(stackPath([], "Solo")).toBe("/stack?name=Solo");
    const many = Array.from({ length: 20 }, (_, index) =>
      entry("mcp", `s${index}`),
    );
    expect(stackPath(many).split(",")).toHaveLength(STACK_LIMIT);
  });
});

describe("stackCategoryCounts", () => {
  it("counts categories, largest first, then by name", () => {
    expect(stackCategoryCounts([...stack, entry("mcp", "other")])).toEqual([
      { category: "mcp", count: 2 },
      { category: "agents", count: 1 },
      { category: "hooks", count: 1 },
      { category: "rules", count: 1 },
      { category: "skills", count: 1 },
    ]);
    expect(stackCategoryCounts([])).toEqual([]);
  });
});
