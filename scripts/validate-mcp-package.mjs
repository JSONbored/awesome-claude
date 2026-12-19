#!/usr/bin/env node

import { execFile as execFileCallback } from "node:child_process";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  assertCardSafetyFlags,
  assertSafetyMetadataShape,
  isRetiredToolSurface,
  parseJsonOutput,
  parseToolPayload,
} from "./lib/mcp-tool-payload.mjs";

const execFile = promisify(execFileCallback);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const packageDir = path.join(repoRoot, "packages", "mcp");
const dataDir = path.join(repoRoot, "apps", "web", "public", "data");
const remoteSmokeUrl = process.env.MCP_PACKAGE_REMOTE_SMOKE_URL || "";
const requireRemoteSafetyMetadata =
  process.env.MCP_PACKAGE_REQUIRE_SAFETY_METADATA === "1";
const packageRequire = createRequire(path.join(packageDir, "package.json"));
const { Client } = await import(
  packageRequire.resolve("@modelcontextprotocol/sdk/client/index.js")
);
const { StdioClientTransport } = await import(
  packageRequire.resolve("@modelcontextprotocol/sdk/client/stdio.js")
);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run(command, args, options = {}) {
  return execFile(command, args, {
    timeout: 120000,
    maxBuffer: 10 * 1024 * 1024,
    ...options,
  });
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function smokeMcpServer(command, args, label, options = {}) {
  const client = new Client({
    name: `heyclaude-package-${label}-smoke`,
    version: "0.1.0",
  });
  const transport = new StdioClientTransport({
    command,
    args,
    stderr: "pipe",
  });

  try {
    await client.connect(transport, { timeout: 30000 });
    const tools = await client.listTools(undefined, { timeout: 30000 });
    const toolNames = tools.tools.map((tool) => tool.name);
    if (
      label === "remote" &&
      !options.requireSafetyMetadata &&
      isRetiredToolSurface(toolNames)
    ) {
      console.warn(
        `${label} smoke: the endpoint still serves the retired tool names (not yet redeployed); skipping tool calls.`,
      );
      return;
    }
    assert(
      toolNames.includes("search"),
      `${label} smoke did not expose search.`,
    );
    if (toolNames.includes("about")) {
      assert(
        tools.tools.every((tool) => tool.annotations?.readOnlyHint === true),
        `${label} smoke tools did not all advertise read-only annotations.`,
      );
    }

    const search = await client.callTool(
      {
        name: "search",
        arguments: { query: "mcp", limit: 1 },
      },
      undefined,
      { timeout: 30000 },
    );
    const text = search.content?.find((item) => item.type === "text")?.text;
    assert(text, `${label} smoke did not return a text tool result.`);
    const result = JSON.parse(text);
    assert(result.ok === true, `${label} smoke search did not return ok.`);
    if (options.requireSafetyMetadata) {
      assert(
        Array.isArray(result.entries) && result.entries.length > 0,
        `${label} smoke search did not return entries for safety metadata validation.`,
      );
      assertCardSafetyFlags(result.entries[0], `${label} smoke search entry`);
    }
    if (toolNames.includes("about")) {
      const about = await client.callTool(
        { name: "about", arguments: {} },
        undefined,
        { timeout: 30000 },
      );
      assert(
        about.structuredContent?.policy?.readOnly === true &&
          about.structuredContent?.policy?.apiKeyRequired === false,
        `${label} smoke about did not include the read-only, no-key policy.`,
      );

      const stats = await client.callTool(
        { name: "about", arguments: { topic: "stats" } },
        undefined,
        { timeout: 30000 },
      );
      assert(
        stats.structuredContent?.ok === true,
        `${label} smoke registry stats did not return structured ok.`,
      );
      const setup = await client.callTool(
        { name: "about", arguments: { topic: "connect", client: "codex" } },
        undefined,
        { timeout: 30000 },
      );
      assert(
        setup.structuredContent?.snippets?.codex?.config?.mcpServers?.heyclaude
          ?.command === "npx",
        `${label} smoke client setup did not return Codex npx config.`,
      );

      const resources = await client.listResources(undefined, {
        timeout: 30000,
      });
      assert(
        resources.resources.some(
          (resource) => resource.uri === "heyclaude://feeds/directory",
        ),
        `${label} smoke did not expose directory resource.`,
      );
      const resourceTemplates = await client.listResourceTemplates(undefined, {
        timeout: 30000,
      });
      assert(
        resourceTemplates.resourceTemplates.some(
          (resource) =>
            resource.uriTemplate === "heyclaude://entry/{category}/{slug}",
        ),
        `${label} smoke did not expose entry resource template.`,
      );
      const directory = await client.readResource(
        { uri: "heyclaude://feeds/directory" },
        { timeout: 30000 },
      );
      assert(
        directory.contents.some(
          (content) =>
            content.mimeType === "application/json" &&
            String(content.text || "").includes('"entries"'),
        ),
        `${label} smoke did not read directory resource JSON.`,
      );

      const prompts = await client.listPrompts(undefined, { timeout: 30000 });
      assert(
        prompts.prompts.some((prompt) => prompt.name === "asset.find"),
        `${label} smoke did not expose workflow prompts.`,
      );
      const prompt = await client.getPrompt(
        {
          name: "install.asset",
          arguments: {
            category: "skills",
            slug: "agent-evals-regression-gate",
            platform: "Codex",
          },
        },
        { timeout: 30000 },
      );
      assert(
        prompt.messages.some((message) =>
          String(message.content?.text || "").includes("view 'asset'"),
        ),
        `${label} smoke did not return install.asset prompt content.`,
      );

      if (options.requireSafetyMetadata) {
        const firstEntry = result.entries[0];
        const detail = await client.callTool(
          {
            name: "entry",
            arguments: {
              category: firstEntry.category,
              slug: firstEntry.slug,
            },
          },
          undefined,
          { timeout: 30000 },
        );
        assertSafetyMetadataShape(
          parseToolPayload(detail).entry,
          `${label} smoke entry detail`,
        );

        const submissionSchema = await client.callTool(
          {
            name: "submission_guide",
            arguments: { topic: "schema", category: "skills" },
          },
          undefined,
          { timeout: 30000 },
        );
        const fieldIds =
          parseToolPayload(submissionSchema).schema?.fields?.map(
            (field) => field.id,
          ) || [];
        assert(
          fieldIds.includes("safety_notes"),
          `${label} smoke submission schema did not expose safety_notes.`,
        );
        assert(
          fieldIds.includes("privacy_notes"),
          `${label} smoke submission schema did not expose privacy_notes.`,
        );
      }
    }
  } finally {
    await client.close().catch(() => {});
  }
}

async function main() {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "heyclaude-mcp-"));
  const installDir = path.join(tempRoot, "install");
  await fs.mkdir(installDir, { recursive: true });

  try {
    const packageJson = await readJson(path.join(packageDir, "package.json"));
    assert(
      packageJson.name === "@heyclaude/mcp",
      "Unexpected MCP package name.",
    );
    assert(packageJson.private !== true, "MCP package must be publishable.");
    assert(
      !packageJson.scripts?.postinstall,
      "MCP package must not run postinstall.",
    );
    assert(
      !packageJson.scripts?.preinstall,
      "MCP package must not run preinstall.",
    );
    assert(!packageJson.scripts?.install, "MCP package must not run install.");
    assert(
      !Object.values(packageJson.dependencies || {}).includes("workspace:*"),
      "MCP package must not publish workspace dependencies.",
    );

    await fs.access(path.join(dataDir, "directory-index.json"));

    const { stdout } = await run(
      "npm",
      ["pack", "--json", "--pack-destination", tempRoot],
      { cwd: packageDir },
    );
    const pack = parseJsonOutput(stdout);
    const files = pack.files.map((file) => file.path);
    assert(
      files.includes("package.json"),
      "Package tarball is missing package.json.",
    );
    assert(files.includes("src/cli.js"), "Package tarball is missing CLI.");
    assert(
      files.includes("src/remote-proxy.js"),
      "Package tarball is missing remote proxy.",
    );
    assert(
      files.includes("src/endpoint-url.js"),
      "Package tarball is missing endpoint URL helpers.",
    );
    assert(
      !files.some((file) => file.startsWith("apps/web/public/data")),
      "Package tarball must not embed generated website data.",
    );

    const tarball = path.join(tempRoot, pack.filename);
    await run(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball],
      { cwd: installDir },
    );

    const binPath = path.join(
      installDir,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "heyclaude-mcp.cmd" : "heyclaude-mcp",
    );
    const help = await run(binPath, ["--help"], { cwd: installDir });
    assert(
      help.stdout.includes("@heyclaude/mcp"),
      "CLI help is missing package name.",
    );
    const version = await run(binPath, ["--version"], { cwd: installDir });
    assert(
      version.stdout.trim() === packageJson.version,
      "CLI version does not match package.json.",
    );

    await smokeMcpServer(binPath, ["--local", "--data-dir", dataDir], "local", {
      requireSafetyMetadata: true,
    });

    if (remoteSmokeUrl) {
      await smokeMcpServer(binPath, ["--url", remoteSmokeUrl], "remote", {
        requireSafetyMetadata: requireRemoteSafetyMetadata,
      });
    } else {
      console.log(
        "Skipping remote packed-package smoke; MCP_PACKAGE_REMOTE_SMOKE_URL is not set.",
      );
    }

    console.log(`Validated packed ${packageJson.name}@${packageJson.version}`);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
