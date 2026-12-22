import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { TOOL_DEFINITIONS } from "../packages/mcp/src/registry.js";
import {
  REVIEW_CASES,
  openAiSubmission,
  openAiSubmissionZip,
} from "../scripts/lib/openai-submission.mjs";
import { readFiles } from "../scripts/lib/skill-packages.mjs";

const plugin = readFiles(
  fileURLToPath(new URL("../integrations/plugin", import.meta.url)),
);
const files = openAiSubmission(plugin);
const paths = files.map((file) => file.path);
const json = (name: string) =>
  JSON.parse(String(files.find((file) => file.path === name)!.content));
const { interface: listing, ...settings } =
  json("plugin.json").extensions["com.openai"];

describe("the ZIP for OpenAI's directory", () => {
  it("has the manifests at its root, and none for another app", () => {
    expect(paths).toEqual(expect.arrayContaining(["plugin.json", "mcp.json"]));
    expect(paths.filter((name) => /claude-plugin|^\.mcp/.test(name))).toEqual(
      [],
    );
    // It takes no plugin that looks at credentials, and none with hooks.
    expect(paths.filter((name) => name.includes("check-setup"))).toEqual([]);
    expect(JSON.stringify(json("plugin.json"))).not.toMatch(
      /check[- ]setup|check (?:my|an existing) /i,
    );
    expect(paths.filter((name) => /hooks\.json$/.test(name))).toEqual([]);
    const zip = openAiSubmissionZip(plugin).toString("latin1");
    for (const name of paths) expect(zip).toContain(name);
    expect(zip).not.toContain("heyclaude/plugin.json");
  });

  it("says that the server needs no sign-in, unlike the public files", () => {
    const auth = { "com.openai": { auth: { type: "none" } } };
    expect(json("mcp.json").mcpServers.heyclaude.extensions).toEqual(auth);
    const own = plugin.find((file) => file.path === "mcp.json")!;
    expect(String(own.data)).not.toContain("extensions");
  });

  it("keeps to the limits of a listing", () => {
    const { description, keywords, version } = json("plugin.json");
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(description.length).toBeLessThanOrEqual(4000);
    expect(keywords.length).toBeLessThanOrEqual(25);
    expect(listing.displayName.length).toBeLessThanOrEqual(30);
    expect(listing.shortDescription.length).toBeLessThanOrEqual(30);
    expect(listing.longDescription.length).toBeLessThanOrEqual(4000);
    expect(listing.developerName.length).toBeLessThanOrEqual(80);
    expect(listing.capabilities.length).toBeLessThanOrEqual(20);
    for (const capability of listing.capabilities)
      expect(capability.length).toBeLessThanOrEqual(120);
    expect(listing.defaultPrompt).toHaveLength(3);
    expect(new Set(listing.defaultPrompt).size).toBe(3);
    for (const prompt of listing.defaultPrompt)
      expect(prompt.length).toBeLessThanOrEqual(128);
    for (const url of [
      listing.websiteURL,
      listing.supportURL,
      listing.privacyPolicyURL,
      listing.termsOfServiceURL,
    ])
      expect(url).toMatch(/^https:\/\/\S{1,1000}$/);
    expect(settings.review).toMatchObject({ commerce: false });
  });

  it("brings the cases for the review, with tools that exist", () => {
    const { positive, negative } = REVIEW_CASES;
    expect(settings.review.test_cases).toEqual(REVIEW_CASES);
    expect(positive).toHaveLength(5);
    expect(negative).toHaveLength(3);
    const tools = TOOL_DEFINITIONS.map((tool) => tool.name);
    for (const { tools_triggered: named } of positive)
      for (const name of named.split(", ")) expect(tools).toContain(name);
    for (const example of [...positive, ...negative])
      for (const text of [
        example.description,
        example.prompt,
        example.expected_behavior,
      ])
        expect(text.trim()).not.toBe("");
  });
});

// https://claude.com/docs/plugins/pre-submission-checklist
describe("Anthropic's checklist", () => {
  const text = (name: string) =>
    String(plugin.find((file) => file.path === name)!.data);

  it("finds a license, a README and the server's address", () => {
    const manifest = JSON.parse(text(".claude-plugin/plugin.json"));
    expect(manifest.license).toBe("MIT");
    expect(manifest.name).toMatch(/^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/);
    const prose = text("README.md").replace(/```[\s\S]*?```/g, "");
    expect(prose.split(/\s+/).length).toBeGreaterThan(40);
    for (const server of Object.values<{ type: string; url: string }>(
      JSON.parse(text(".mcp.json")).mcpServers,
    )) {
      expect(server.type).toBe("http");
      expect(server.url).toMatch(/^https:\/\//);
    }
  });

  it("holds no version for a file that the scan cannot read", () => {
    expect(plugin.length).toBeLessThanOrEqual(512);
    for (const { path: name, data } of plugin) {
      expect(name).toMatch(/\.(?:json|md|mjs|png)$/);
      if (!name.endsWith(".png"))
        expect(data.length, name).toBeLessThan(256 * 1024);
    }
  });

  // The directory refuses a tool without a title or a hint on what it changes.
  it("finds the hints on every tool of the connector", () => {
    for (const { name, title, annotations } of TOOL_DEFINITIONS) {
      expect(name.length).toBeLessThanOrEqual(64);
      expect(title).toBeTruthy();
      expect(annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      });
    }
  });

  // Both directories want to read when a tool is for, and no calls beyond that.
  it("finds in each description when the tool is used", () => {
    for (const { name, description } of TOOL_DEFINITIONS) {
      expect(description, name).toContain("Use when the user ");
      expect(description, name).not.toMatch(
        /start here|always|before anything/i,
      );
    }
  });

  // Both directories want inputs that serve the task, not statistics.
  it("finds no input for statistics", () => {
    for (const { name, inputSchema } of TOOL_DEFINITIONS) {
      expect(JSON.stringify(inputSchema), name).not.toMatch(/analytics/i);
      const inputs = Object.keys(inputSchema.properties as object);
      for (const old of ["context", "conversation_id", "llm_model"])
        expect(inputs, name).not.toContain(old);
    }
  });
});
