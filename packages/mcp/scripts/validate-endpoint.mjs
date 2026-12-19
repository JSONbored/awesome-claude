#!/usr/bin/env node

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { normalizeEndpointUrl } from "../src/endpoint-url.js";
import { READ_ONLY_TOOL_NAMES } from "../src/registry.js";

const baselineToolNames = [
  "search",
  "recommend",
  "entry",
  "compare",
  "trust",
  "install",
  "about",
  "submission_guide",
  "submission_draft",
];

// Production serves the retired tool names between the merge of the nine-tool
// surface and its deploy. A run in that window skips the tool calls. Remove
// once the nine tools are live.
function isRetiredToolSurface(toolNames) {
  return !toolNames.includes("search") && toolNames.includes("registry.search");
}

function parseArgs(argv) {
  const args = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (!value.startsWith("--")) continue;
    if (value === "--strict-tools") {
      args.set("strict-tools", "1");
      continue;
    }
    if (value === "--require-safety-metadata") {
      args.set("require-safety-metadata", "1");
      continue;
    }
    args.set(value.slice(2), argv[index + 1] ?? "");
    index += 1;
  }
  return args;
}

function parseToolResult(result) {
  const text = result?.content?.find((item) => item?.type === "text")?.text;
  if (!text) throw new Error("MCP tool response did not include text content.");
  return JSON.parse(text);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertSubmitUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    throw new Error(
      "submission_draft links did not return an absolute submit URL.",
    );
  }
  assert(
    url.protocol === "https:",
    "submission_draft links submit URL must use HTTPS.",
  );
  assert(
    url.origin === "https://heyclau.de",
    "submission_draft links submit URL used the wrong origin.",
  );
  assert(
    url.pathname === "/submit",
    "submission_draft links did not return the submit URL.",
  );
}

function assertSafetyMetadataShape(payload, label) {
  assert(
    Array.isArray(payload?.safetyNotes),
    `${label} did not expose safetyNotes as an array.`,
  );
  assert(
    Array.isArray(payload?.privacyNotes),
    `${label} did not expose privacyNotes as an array.`,
  );
}

// List answers are short cards: each says whether the entry has safety and
// privacy notes; the notes themselves are in the entry and trust tools.
function assertCardSafetyFlags(payload, label) {
  assert(
    typeof payload?.hasSafetyNotes === "boolean",
    `${label} did not expose hasSafetyNotes as a boolean.`,
  );
  assert(
    typeof payload?.hasPrivacyNotes === "boolean",
    `${label} did not expose hasPrivacyNotes as a boolean.`,
  );
}

async function validateHttpGuards(endpointUrl) {
  const options = await fetch(endpointUrl, { method: "OPTIONS" });
  assert(options.status === 204, `OPTIONS returned ${options.status}`);
  assert(
    String(options.headers.get("access-control-allow-methods") || "").includes(
      "POST",
    ),
    "OPTIONS did not expose POST in access-control-allow-methods.",
  );
  assert(
    options.headers.get("cache-control") === "no-store",
    "OPTIONS did not return cache-control: no-store.",
  );

  const invalidContentType = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "text/plain",
    },
    body: "{}",
  });
  assert(
    invalidContentType.status === 415 || invalidContentType.status === 403,
    `text/plain POST returned ${invalidContentType.status}`,
  );

  const forbiddenOrigin = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      origin: "https://example.invalid",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "forbidden-origin",
      method: "tools/list",
      params: {},
    }),
  });
  assert(
    forbiddenOrigin.status === 403,
    `forbidden origin POST returned ${forbiddenOrigin.status}`,
  );
}

function validateToolList(toolNames, strictTools) {
  if (strictTools) {
    assert(
      JSON.stringify(toolNames) === JSON.stringify(READ_ONLY_TOOL_NAMES),
      `Unexpected tool list: ${toolNames.join(", ")}`,
    );
    return;
  }

  for (const toolName of baselineToolNames) {
    assert(
      toolNames.includes(toolName),
      `Deployed MCP endpoint is missing baseline tool: ${toolName}`,
    );
  }
}

async function validateMcpTools(endpointUrl, options = {}) {
  const client = new Client({
    name: "heyclaude-endpoint-validator",
    version: "0.1.0",
  });
  const transport = new StreamableHTTPClientTransport(endpointUrl);

  try {
    await client.connect(transport);

    const tools = await client.listTools();
    const toolNames = tools.tools.map((tool) => tool.name);
    if (!options.strictTools && isRetiredToolSurface(toolNames)) {
      console.warn(
        "The endpoint still serves the retired tool names (not yet redeployed); skipping tool calls.",
      );
      return { skipped: true };
    }
    validateToolList(toolNames, options.strictTools);
    const hasVersionTwoSurface = toolNames.includes("about");
    if (hasVersionTwoSurface) {
      assert(
        tools.tools.every((tool) => tool.annotations?.readOnlyHint === true),
        "All HeyClaude MCP tools must advertise read-only annotations.",
      );
      assert(
        tools.tools.every((tool) => tool.outputSchema?.type === "object"),
        "All HeyClaude MCP tools must expose object output schemas.",
      );

      const resources = await client.listResources();
      assert(
        resources.resources.some(
          (resource) => resource.uri === "heyclaude://feeds/directory",
        ),
        "MCP resources did not expose the directory feed resource.",
      );
      const directoryResource = await client.readResource({
        uri: "heyclaude://feeds/directory",
      });
      assert(
        directoryResource.contents?.[0]?.mimeType === "application/json",
        "Directory resource did not return JSON content.",
      );

      const prompts = await client.listPrompts();
      assert(
        prompts.prompts.some((prompt) => prompt.name === "asset.find"),
        "MCP prompts did not expose asset.find.",
      );
      const installPrompt = await client.getPrompt({
        name: "install.asset",
        arguments: { category: "mcp", slug: "example", platform: "Codex" },
      });
      assert(
        installPrompt.messages?.[0]?.content?.text?.includes("view 'asset'"),
        "install.asset prompt did not name the entry tool's asset view.",
      );
    }

    const search = parseToolResult(
      await client.callTool({
        name: "search",
        arguments: { query: "mcp", limit: 2 },
      }),
    );
    assert(search.ok === true, "search did not return ok: true.");
    assert(
      Array.isArray(search.entries) && search.entries.length > 0,
      "search did not return entries.",
    );
    if (options.requireSafetyMetadata) {
      assertCardSafetyFlags(search.entries[0], "search first entry");
    }

    if (toolNames.includes("about")) {
      const info = parseToolResult(
        await client.callTool({
          name: "about",
          arguments: {},
        }),
      );
      assert(info.ok === true, "about did not return ok.");
      assert(
        info.endpoint?.auth === "none",
        "about did not expose the public no-key access model.",
      );
      assert(
        info.endpoint?.rateLimit?.binding === "API_MCP_RATE_LIMIT",
        "about did not expose the MCP rate-limit binding.",
      );
    }

    {
      const listed = parseToolResult(
        await client.callTool({
          name: "search",
          arguments: { category: "mcp", limit: 2 },
        }),
      );
      assert(listed.ok === true, "search without a query did not return ok.");
      assert(
        Array.isArray(listed.entries) && listed.entries.length > 0,
        "search listing did not return entries.",
      );
    }

    if (toolNames.includes("about")) {
      const stats = parseToolResult(
        await client.callTool({
          name: "about",
          arguments: { topic: "stats" },
        }),
      );
      assert(stats.ok === true, "about stats did not return ok.");
      assert(
        stats.registry && typeof stats.registry === "object",
        "about stats did not return registry counts.",
      );
    }

    const first = search.entries[0];
    const detail = parseToolResult(
      await client.callTool({
        name: "entry",
        arguments: { category: first.category, slug: first.slug },
      }),
    );
    assert(detail.ok === true, "entry did not return ok: true.");
    assert(
      detail.key === `${first.category}:${first.slug}`,
      "entry returned the wrong entry.",
    );
    if (options.requireSafetyMetadata) {
      assertSafetyMetadataShape(detail.entry, "entry entry");
    }

    {
      const asset = parseToolResult(
        await client.callTool({
          name: "entry",
          arguments: {
            category: first.category,
            slug: first.slug,
            view: "asset",
          },
        }),
      );
      assert(asset.ok === true, "entry asset view did not return ok.");
      assert(
        asset.primaryAsset || asset.assets?.length,
        "entry asset view did not return any copyable asset.",
      );
    }

    const feeds = parseToolResult(
      await client.callTool({
        name: "about",
        arguments: { topic: "feeds" },
      }),
    );
    assert(feeds.ok === true, "about feeds did not return ok.");
    assert(
      feeds.artifacts?.directory === "/data/directory-index.json",
      "about feeds did not expose the directory artifact.",
    );

    const schema = parseToolResult(
      await client.callTool({
        name: "submission_guide",
        arguments: { topic: "schema", category: "mcp" },
      }),
    );
    assert(schema.ok === true, "submission_guide schema did not return ok.");
    assert(
      schema.prIntake?.mode === "github_app_user_fork_pr",
      "submission_guide schema did not return PR-first intake metadata.",
    );
    if (options.requireSafetyMetadata) {
      const fieldIds = schema.schema?.fields?.map((field) => field.id) || [];
      assert(
        fieldIds.includes("safety_notes"),
        "submission_guide schema did not expose safety_notes.",
      );
      assert(
        fieldIds.includes("privacy_notes"),
        "submission_guide schema did not expose privacy_notes.",
      );
    }

    const urls = parseToolResult(
      await client.callTool({
        name: "submission_draft",
        arguments: {
          action: "links",
          fields: {
            category: "mcp",
            name: "Endpoint Validation MCP",
            docs_url: "https://example.com/docs",
            description:
              "Endpoint validation draft for the HeyClaude MCP submission helpers.",
            install_command: "npx -y endpoint-validation-mcp",
            usage_snippet: "Use this draft to validate MCP route behavior.",
          },
        },
      }),
    );
    assert(urls.ok === true, "submission_draft links did not return ok.");
    assertSubmitUrl(urls.submitUrl);

    {
      const prepared = parseToolResult(
        await client.callTool({
          name: "submission_draft",
          arguments: {
            action: "prepare",
            fields: {
              category: "mcp",
              name: "Endpoint Validation MCP",
              docs_url: "https://example.com/docs",
              description:
                "Endpoint validation draft for the HeyClaude MCP submission helpers.",
              install_command: "npx -y endpoint-validation-mcp",
              usage_snippet: "Use this draft to validate MCP route behavior.",
            },
          },
        }),
      );
      assert(
        prepared.prDraft?.body,
        "submission_draft prepare did not return a canonical PR draft body.",
      );
      assert(
        String(prepared.submissionPolicy || "").includes(
          "Maintainers review every entry",
        ),
        "submission_draft prepare did not expose the maintainer-reviewed policy.",
      );
    }

    const invalid = parseToolResult(
      await client.callTool({
        name: "search",
        arguments: { limit: 100, unexpected: true },
      }),
    );
    assert(invalid.ok === false, "Invalid search call did not fail.");
    assert(
      invalid.error?.code === "invalid_request",
      "Invalid search call did not return invalid_request.",
    );
  } finally {
    await client.close();
  }
}

const args = parseArgs(process.argv.slice(2));
const endpointUrlRaw = args.get("url") || process.env.MCP_ENDPOINT_URL;
const endpointUrl = endpointUrlRaw ? normalizeEndpointUrl(endpointUrlRaw) : "";
const strictTools =
  args.get("strict-tools") === "1" ||
  process.env.MCP_ENDPOINT_STRICT_TOOLS === "1";
const requireSafetyMetadata =
  args.get("require-safety-metadata") === "1" ||
  process.env.MCP_ENDPOINT_REQUIRE_SAFETY_METADATA === "1";

if (!endpointUrl) {
  console.error(
    "Missing --url or MCP_ENDPOINT_URL for MCP endpoint validation.",
  );
  process.exit(1);
}

try {
  await validateHttpGuards(endpointUrl);
  const outcome = await validateMcpTools(endpointUrl, {
    strictTools,
    requireSafetyMetadata,
  });
  console.log(
    outcome?.skipped
      ? `Checked HTTP guards only at ${endpointUrl.toString()}; tool calls were skipped.`
      : `Validated HeyClaude MCP endpoint at ${endpointUrl.toString()}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
