import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  callRegistryTool,
  DRAFT_IDENTITY_FIELDS,
  draftIdentityFields,
  READ_ONLY_TOOL_NAMES,
  resolveToolOperation,
  TOOL_DEFINITIONS,
  TOOL_OPERATIONS,
} from "../packages/mcp/src/registry.js";
import {
  OPERATION_INPUT_SCHEMAS,
  TOOL_INPUT_SCHEMAS,
} from "../packages/mcp/src/schemas.js";
import {
  TOOL_OUTPUT_PROPERTIES,
  toolOutputSchema,
} from "../packages/mcp/src/tool-output-schemas-lib.js";
import { repoRoot } from "./helpers/registry-fixtures";

const dataDir = path.join(repoRoot, "apps/web/public/data");
const packageRequire = createRequire(
  path.join(repoRoot, "packages/mcp/package.json"),
);
// The MCP SDK checks a tool's structured answer against its outputSchema with
// Ajv, so the same validator is used here.
const sdkRequire = createRequire(
  packageRequire.resolve("@modelcontextprotocol/sdk/package.json"),
);
const Ajv = sdkRequire("ajv");

const [one, two] = (
  JSON.parse(
    fs.readFileSync(path.join(dataDir, "directory-index.json"), "utf8"),
  ).entries as Array<{ category: string; slug: string }>
)
  .filter((entry) => entry.category === "mcp")
  .slice(0, 2)
  .map(({ category, slug }) => ({ category, slug }));
const draft = {
  name: "Route Test MCP",
  category: "mcp",
  github_url: "https://github.com/example/route-test-mcp",
  description: "A draft used to exercise the submission tools.",
};

/** One call per operation, by tool. */
const CALLS: Array<[string, Record<string, unknown>, string]> = [
  ["search", { query: "postgres", limit: 2 }, "registry.search"],
  ["search", { category: "mcp", limit: 2 }, "registry.list"],
  ["search", { query: "postgres", offset: 0 }, "registry.list"],
  ["search", { sort: "recent", limit: 2 }, "registry.updates"],
  ["search", { since: "2026-01-01" }, "registry.updates"],
  ["recommend", { task: "query a postgres database" }, "registry.recommend"],
  [
    "recommend",
    { task: "review pull requests", mode: "toolbox" },
    "registry.plan",
  ],
  ["entry", one, "entry.detail"],
  ["entry", { ...one, view: "asset" }, "entry.asset"],
  ["entry", { ...one, view: "related", limit: 2 }, "entry.related"],
  ["compare", { entries: [one, two] }, "entry.compare"],
  ["compare", { entries: [one, two], by: "trust" }, "entry.coverage"],
  ["trust", { entries: [one] }, "entry.trust"],
  ["trust", { entries: [one, two] }, "entry.safety"],
  ["trust", { entries: [one], view: "review" }, "entry.safety"],
  ["install", { ...one, client: "codex" }, "install.plan"],
  [
    "install",
    { ...one, client: "codex", view: "guidance" },
    "install.guidance",
  ],
  [
    "install",
    { slug: "no-such-skill", view: "compatibility" },
    "install.compatibility",
  ],
  ["install", { slug: "no-such-skill", view: "adapter" }, "install.adapter"],
  ["about", {}, "registry.info"],
  ["about", { topic: "stats" }, "registry.stats"],
  ["about", { topic: "feeds" }, "registry.feeds"],
  ["about", { topic: "connect", client: "cursor" }, "install.setup"],
  ["submission_guide", { category: "mcp" }, "submission.guidance"],
  [
    "submission_guide",
    { topic: "schema", category: "mcp" },
    "submission.schema",
  ],
  [
    "submission_guide",
    { topic: "examples", category: "mcp" },
    "submission.examples",
  ],
  ["submission_guide", { topic: "policy" }, "submission.policy"],
  [
    "submission_draft",
    { action: "review", fields: draft },
    "submission.review",
  ],
  [
    "submission_draft",
    { action: "validate", fields: draft },
    "submission.validate",
  ],
  [
    "submission_draft",
    { action: "duplicates", fields: draft },
    "submission.duplicates",
  ],
  [
    "submission_draft",
    { action: "prepare", fields: draft },
    "submission.prepare",
  ],
  ["submission_draft", { action: "links", fields: draft }, "submission.urls"],
];

describe("the nine tools", () => {
  it("are the only tools, each with an input schema and its operations", () => {
    expect(READ_ONLY_TOOL_NAMES).toHaveLength(9);
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual(
      READ_ONLY_TOOL_NAMES,
    );
    expect(Object.keys(TOOL_INPUT_SCHEMAS)).toEqual(READ_ONLY_TOOL_NAMES);
    expect(Object.keys(TOOL_OPERATIONS)).toEqual(READ_ONLY_TOOL_NAMES);
    expect(Object.keys(TOOL_OUTPUT_PROPERTIES)).toEqual(READ_ONLY_TOOL_NAMES);
  });

  it("reach every operation exactly once and nothing else", () => {
    const routed = Object.values(TOOL_OPERATIONS).flat();
    expect([...routed].sort()).toEqual(
      Object.keys(OPERATION_INPUT_SCHEMAS).sort(),
    );
    expect(new Set(routed).size).toBe(routed.length);
  });

  it("have a call in this file for every operation", () => {
    const covered = new Set(CALLS.map(([, , operation]) => operation));
    for (const operation of Object.keys(OPERATION_INPUT_SCHEMAS)) {
      expect(covered, operation).toContain(operation);
    }
  });

  it("keep a top-level object input schema with no combinators", () => {
    for (const tool of TOOL_DEFINITIONS) {
      const schema = tool.inputSchema as Record<string, unknown>;
      expect(schema.type, tool.name).toBe("object");
      expect(schema.additionalProperties, tool.name).toBe(false);
      for (const key of ["oneOf", "anyOf", "allOf"]) {
        expect(schema, tool.name).not.toHaveProperty(key);
      }
    }
  });

  it("keep the tool list small", () => {
    // 29 tools with generic output schemas were 41.8 KB.
    const bytes = JSON.stringify({ tools: TOOL_DEFINITIONS }).length;
    expect(bytes).toBeLessThan(24_000);
  });
});

describe("resolveToolOperation", () => {
  it.each(CALLS)("routes %s %j to %s", (name, args, operation) => {
    const parsed = TOOL_INPUT_SCHEMAS[name].parse(args);
    const route = resolveToolOperation(name, parsed);
    expect(route).toMatchObject({ operation });
    // The operation gets only arguments its own schema accepts.
    const routed = route as {
      operation: string;
      args: Record<string, unknown>;
    };
    expect(() =>
      OPERATION_INPUT_SCHEMAS[routed.operation].parse(routed.args),
    ).not.toThrow();
  });

  it("passes the operation its own argument names", () => {
    expect(
      resolveToolOperation("recommend", { task: "x y", mode: "toolbox" }),
    ).toEqual({ operation: "registry.plan", args: { goal: "x y" } });
    expect(
      resolveToolOperation("install", {
        slug: "s",
        client: "cursor",
        view: "adapter",
      }),
    ).toEqual({
      operation: "install.adapter",
      args: { slug: "s", platform: "cursor" },
    });
    expect(resolveToolOperation("trust", { entries: [one] })).toEqual({
      operation: "entry.trust",
      args: one,
    });
  });

  it("caps a pick at five entries and leaves a toolbox at its limit", () => {
    expect(
      resolveToolOperation("recommend", { task: "x y", limit: 9 }),
    ).toEqual({
      operation: "registry.recommend",
      args: { task: "x y", limit: 5 },
    });
    expect(
      resolveToolOperation("recommend", {
        task: "x y",
        mode: "toolbox",
        limit: 9,
      }),
    ).toEqual({ operation: "registry.plan", args: { goal: "x y", limit: 9 } });
  });

  it("drops arguments that belong to another view", () => {
    expect(
      resolveToolOperation("entry", { ...one, bodyMode: "full", limit: 3 }),
    ).toEqual({
      operation: "entry.detail",
      args: { ...one, bodyMode: "full" },
    });
    expect(
      resolveToolOperation("about", { topic: "stats", client: "cursor" }),
    ).toEqual({ operation: "registry.stats", args: {} });
  });

  it("refuses arguments that do not fit together", () => {
    expect(
      resolveToolOperation("search", { sort: "recent", offset: 10 }),
    ).toEqual({ error: expect.stringContaining("offset") });
    expect(
      resolveToolOperation("trust", { entries: [one, two], view: "explain" }),
    ).toEqual({ error: expect.stringContaining("exactly one") });
  });

  it("refuses a name that is not a tool, including inherited keys", () => {
    for (const name of ["registry.search", "constructor", "toString", ""]) {
      expect(resolveToolOperation(name, {})).toEqual({
        error: expect.stringContaining("Unknown"),
      });
    }
  });
});

describe("draft duplicate search", () => {
  it("hands the operation the draft's names and URLs alone", () => {
    const fields = {
      category: "mcp",
      slug: "demo",
      name: "Demo",
      github_url: "https://github.com/o/r",
      brand_domain: "example.com",
      description: "not part of the search",
      contact_email: "private@example.test",
      full_copyable_content: "private body",
    };
    expect(draftIdentityFields(fields)).toEqual({
      category: "mcp",
      slug: "demo",
      name: "Demo",
      github_url: "https://github.com/o/r",
      brand_domain: "example.com",
    });
    expect(draftIdentityFields(undefined)).toEqual({});
    expect(
      resolveToolOperation("submission_draft", {
        action: "duplicates",
        fields,
        duplicateLimit: 3,
      }),
    ).toEqual({
      operation: "submission.duplicates",
      args: { fields: draftIdentityFields(fields), limit: 3 },
    });
    for (const field of DRAFT_IDENTITY_FIELDS) {
      expect(
        TOOL_INPUT_SCHEMAS.submission_draft.shape.fields.shape,
      ).toHaveProperty(field);
    }
  });

  it("finds what a review finds for the same draft", async () => {
    // The slug comes from the name, as the registry would derive it.
    const target = one;
    const fields = { category: target.category, name: target.slug };
    const options = { dataDir };
    const review = await callRegistryTool(
      "submission_draft",
      { action: "review", fields },
      options,
    );
    const duplicates = await callRegistryTool(
      "submission_draft",
      { action: "duplicates", fields },
      options,
    );
    const reviewKeys = (
      review.duplicateReview as { matches: Array<{ key: string }> }
    ).matches.map((match) => match.key);
    const duplicateKeys = (duplicates.matches as Array<{ key: string }>).map(
      (match) => match.key,
    );
    expect(duplicateKeys).toEqual(reviewKeys);
    expect(duplicateKeys).toContain(`${target.category}:${target.slug}`);
  });
});

describe("tool answers", () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validators = Object.fromEntries(
    READ_ONLY_TOOL_NAMES.map((name) => [
      name,
      ajv.compile(toolOutputSchema(name)),
    ]),
  );
  const options = {
    dataDir,
    fetchPublicApi: async () => {
      throw new Error("no network in tests");
    },
  };

  it.each(CALLS)("%s %j matches its output schema", async (name, args) => {
    const result = await callRegistryTool(name, args, options);
    const valid = validators[name](result);
    expect(
      validators[name].errors ?? [],
      JSON.stringify(result).slice(0, 300),
    ).toEqual([]);
    expect(valid).toBe(true);
    expect(typeof result.ok).toBe("boolean");
    if (name !== "about") expect(result).not.toHaveProperty("policy");
  });

  it("answers bad arguments with an error that matches the schema", async () => {
    for (const [name, args] of [
      ["search", { unexpected: true }],
      ["search", { category: "not-a-category" }],
      ["entry", { category: "mcp", slug: "no-such-entry-here" }],
      ["install", { slug: "x", client: "not-a-client" }],
      ["trust", { entries: [one, two], view: "explain" }],
    ] as Array<[string, Record<string, unknown>]>) {
      const result = await callRegistryTool(name, args, options);
      expect(result.ok, name).toBe(false);
      expect(validators[name](result), name).toBe(true);
    }
  });

  it("matches the schema when a draft has no category yet", async () => {
    const result = await callRegistryTool(
      "submission_draft",
      { action: "prepare", fields: {} },
      options,
    );
    expect(result.prDraft).toBeNull();
    expect(validators.submission_draft(result)).toBe(true);
  });

  it("says which view needs a missing argument", async () => {
    for (const view of [undefined, "guidance"]) {
      const result = await callRegistryTool(
        "install",
        { slug: "x", ...(view ? { view } : {}) },
        options,
      );
      expect(result).toMatchObject({
        ok: false,
        error: {
          code: "invalid_request",
          message: expect.stringContaining("category is required"),
        },
      });
    }
  });

  it("treats a client given to about as a request for its config", async () => {
    expect(resolveToolOperation("about", { client: "cursor" })).toEqual({
      operation: "install.setup",
      args: { client: "cursor" },
    });
    expect(resolveToolOperation("about", {})).toMatchObject({
      operation: "registry.info",
    });
  });

  it("names the operation's argument when the operation rejects a value", async () => {
    const result = await callRegistryTool(
      "install",
      { slug: "x", category: "mcp", client: "not-a-client" },
      options,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "invalid_request",
        details: [expect.objectContaining({ path: "client" })],
      },
    });
  });

  it("refuses the retired tool names", async () => {
    for (const name of ["registry.search", "entry.detail", "install.plan"]) {
      expect(await callRegistryTool(name, {}, options)).toMatchObject({
        ok: false,
        error: { code: "invalid_request" },
      });
    }
  });

  it("throws for an output schema of a name that is not a tool", () => {
    expect(() => toolOutputSchema("registry.search")).toThrow(
      "Unknown HeyClaude MCP tool output schema: registry.search",
    );
  });
});
