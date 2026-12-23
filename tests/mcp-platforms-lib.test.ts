import { describe, expect, it } from "vitest";

import {
  SITE_URL,
  buildSkillPlatformCompatibility,
  platformFeedSlug,
} from "../packages/mcp/src/platforms-lib.js";
import {
  SITE_URL as siteUrlFromWrapper,
  buildSkillPlatformCompatibility as buildCompatibilityFromWrapper,
  platformFeedSlug as platformFeedSlugFromWrapper,
} from "../packages/mcp/src/platforms.js";
import {
  INSTALL_PLAN_CLIENTS,
  buildInstallPlan,
} from "../packages/registry/src/install-plan-lib.js";

describe("platforms-lib feed slugs", () => {
  it("normalizes platform feed slugs with ampersand expansion and separators", () => {
    expect(platformFeedSlug("Claude & Cursor")).toBe("claude-and-cursor");
    expect(platformFeedSlug(" Claude---Code!! ")).toBe("claude-code");
    expect(platformFeedSlug("")).toBe("");
  });
});

describe("platforms-lib skill compatibility", () => {
  it("builds default skill compatibility while preserving explicit metadata", () => {
    expect(buildSkillPlatformCompatibility({ category: "mcp" })).toEqual([]);
    expect(buildSkillPlatformCompatibility({ category: "tools" })).toEqual([]);
    expect(buildSkillPlatformCompatibility({ category: "rules" })).toEqual([]);

    const explicit = [
      {
        platform: "Custom",
        support: "native-skill",
        artifact: "custom",
        installHint: "Use the custom installer.",
      },
    ];
    expect(
      buildSkillPlatformCompatibility({
        category: "skills",
        platformCompatibility: explicit,
      }),
    ).toBe(explicit);

    const compatibility = buildSkillPlatformCompatibility({
      category: "skills",
      slug: "branch-matrix",
    });
    expect(compatibility.map((item) => item.platform)).toEqual([
      "Claude",
      "Codex",
      "Windsurf",
      "Gemini",
      "Cursor",
      "Generic AGENTS",
    ]);
    expect(
      compatibility.find((item) => item.platform === "Cursor"),
    ).toMatchObject({
      support: "native-skill",
      artifact: "SKILL.md package",
      adapterUrl: "/data/skill-adapters/cursor/branch-matrix.mdc",
    });
  });

  it("names the file that an agent or a rule becomes in an app", () => {
    const files = (category: string) =>
      buildSkillPlatformCompatibility({ category, slug: "a", body: "Text" });
    expect(files("agents").map((item) => item.artifact)).toEqual([
      ".claude/agents/a.md",
      ".codex/agents/a.toml",
    ]);
    expect(files("rules")[2]).toEqual({
      platform: "cursor",
      support: "native-file",
      artifact: ".cursor/rules/a.mdc",
      installHint:
        "Install it with `npx -y @heyclaude/mcp install rules/a --client cursor --write`.",
    });
    // The same files as the plan that the command follows.
    for (const category of ["agents", "rules"]) {
      const entry = { category, slug: "a", title: "A", body: "Text" };
      expect(
        files(category).map(({ platform, artifact }) => [platform, artifact]),
      ).toEqual(
        INSTALL_PLAN_CLIENTS.flatMap((client) =>
          buildInstallPlan(entry, client).steps.map((step) => [
            client,
            step.path,
          ]),
        ),
      );
    }
  });

  it("names the apps that a server has a setup for", () => {
    const compatibility = (server: object, supportedPlatforms?: string[]) =>
      buildSkillPlatformCompatibility({
        category: "mcp",
        slug: "example-mcp",
        supportedPlatforms,
        configSnippet: JSON.stringify({ mcpServers: { example: server } }),
      });
    const apps = (...args: Parameters<typeof compatibility>) =>
      compatibility(...args).map((item) => item.platform);
    const npx = { command: "npx", args: ["-y", "example-mcp@latest"] };
    const setups = [
      "claude-code",
      "claude-desktop",
      "codex",
      "cursor",
      "vscode",
      "windsurf",
      "gemini",
      "zed",
    ];

    expect(apps(npx)).toEqual([...setups, "antigravity"]);
    // Also one that no button installs, and only those that the entry names.
    expect(apps({ command: "docker", args: ["run", "a/b"] })).toEqual(setups);
    expect(apps(npx, ["claude-code", "codex"])).toEqual([
      "claude-code",
      "codex",
    ]);
    expect(compatibility(npx)[1]).toEqual({
      platform: "claude-desktop",
      support: "native-mcp",
      artifact: "MCP server config",
      installHint: "Add the MCP server config to the Claude app.",
    });
  });
});

describe("platforms re-export compatibility", () => {
  it("keeps the public wrapper wired to the extracted lib", () => {
    expect(siteUrlFromWrapper).toBe(SITE_URL);
    expect(platformFeedSlugFromWrapper).toBe(platformFeedSlug);
    expect(buildCompatibilityFromWrapper).toBe(buildSkillPlatformCompatibility);
  });
});

describe("platforms-lib slug and compatibility edge cases", () => {
  it("keeps digits and joins ampersands adjacent to alphanumerics", () => {
    expect(platformFeedSlug("a1&b2")).toBe("a1-andb2");
    expect(platformFeedSlug("Claude 2 & Code 3")).toBe("claude-2-and-code-3");
  });

  it("builds default skill compatibility for a skills entry without a slug", () => {
    const compatibility = buildSkillPlatformCompatibility({
      category: "skills",
    });
    expect(compatibility.length).toBeGreaterThan(0);
    expect(compatibility[0].platform).toBe("Claude");
  });
});
