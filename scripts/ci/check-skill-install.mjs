// Installs packaged skills as a reader does, with the official skills CLI and
// nothing but the address of the skill's page, then checks what landed in the
// agent's folder.
//
//   node scripts/ci/check-skill-install.mjs                     what this checkout would publish
//   node scripts/ci/check-skill-install.mjs https://heyclau.de  the live site

import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const CLI = "skills@1.12.1";
const liveOrigin = process.argv[2];
// One skill that is a single SKILL.md, one the build makes from the instructions
// on its page, and one that ships a reference file.
const SAMPLES = {
  "audio-transcription-summarization": ["SKILL.md"],
  "authjs-nextjs-authentication": ["SKILL.md"],
  "heyclaude-content-submission-factory": [
    "SKILL.md",
    "references/category-fields.md",
  ],
};
const run = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

/** The samples as the build publishes them from this checkout. */
async function samplePackages() {
  const { buildContentEntryFromMdx } =
    await import("@heyclaude/registry/content-builder");
  const { pageInstalledSkills } = await import("../lib/agent-skills-index.mjs");
  const { readSkillPackages } = await import("../lib/skill-packages.mjs");
  const contentRoot = path.join(repoRoot, "content");
  const entries = Object.keys(SAMPLES).map((slug) => {
    const fileName = `${slug}.mdx`;
    const filePath = path.join(contentRoot, "skills", fileName);
    return buildContentEntryFromMdx({
      category: "skills",
      fileName,
      filePath,
      source: fs.readFileSync(filePath, "utf8"),
      repoRoot,
      contentRoot,
    });
  });
  return pageInstalledSkills(
    readSkillPackages(path.join(contentRoot, "skills")),
    entries,
  );
}

/** Serve the files the build publishes for `packages` on a free local port. */
async function serve(packages) {
  const { agentSkillFiles } = await import("../lib/agent-skills-index.mjs");
  const files = new Map(
    agentSkillFiles(packages).map((file) => [`/${file.path}`, file.data]),
  );
  const server = http.createServer((request, response) => {
    const data = files.get(new URL(request.url, "http://localhost").pathname);
    response.writeHead(data ? 200 : 404).end(data ?? "Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

/** Install one skill and return the folder the CLI wrote for Claude Code. */
async function install(origin, slug, cwd) {
  const page = `${origin}/entry/skills/${slug}`;
  const { stdout, stderr } = await run(
    "npx",
    ["-y", CLI, "add", page, "--agent", "claude-code", "--yes"],
    {
      cwd,
      env: { ...process.env, DISABLE_TELEMETRY: "1", NO_COLOR: "1" },
      timeout: 120_000,
    },
  );
  const folder = path.join(cwd, ".claude/skills", slug);
  for (const file of SAMPLES[slug]) {
    assert.ok(
      fs.existsSync(path.join(folder, file)),
      `${page} installed no ${file}\n${stdout}${stderr}`,
    );
  }
  return folder;
}

// The live check runs without dependencies installed, so it reads no packages.
const packages = liveOrigin ? [] : await samplePackages();
const server = liveOrigin ? null : await serve(packages);
const origin = liveOrigin ?? `http://127.0.0.1:${server.address().port}`;
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-install-"));
try {
  for (const slug of Object.keys(SAMPLES)) {
    const folder = await install(origin, slug, cwd);
    const skillMd = fs.readFileSync(path.join(folder, "SKILL.md"), "utf8");
    assert.match(skillMd, new RegExp(`^name: "?${slug}"?$`, "m"));
    const files = packages.find((item) => item.slug === slug)?.files ?? [];
    for (const file of files) {
      const installed = fs.readFileSync(path.join(folder, file.path));
      assert.ok(installed.equals(file.data), `${slug}/${file.path} differs`);
    }
    console.log(`Installed ${slug} from ${origin}/entry/skills/${slug}`);
  }
} finally {
  server?.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}
