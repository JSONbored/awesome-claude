import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import prettier from "prettier";

import {
  categorySpec,
  buildRegistryArtifactSet,
  parseAbbreviatedCount,
} from "@heyclaude/registry";
import {
  buildContentEntryFromMdx,
  DEFAULT_DIRECTORY_REPO_URL,
  parseGitHubRepo,
} from "@heyclaude/registry/content-builder";
import { dependsOnRepo } from "@heyclaude/registry/entry-source";

import {
  agentSkillFiles,
  pageInstalledSkills,
} from "./lib/agent-skills-index.mjs";
import { pickAtlasEntry } from "./lib/atlas-entry.mjs";
import { artifactOutputPath } from "./lib/artifact-output-path.mjs";
import {
  entryContentUpdatedAt,
  parseGitContentUpdatedAt,
} from "./lib/git-content-updated-at.mjs";
import {
  entryPackageLicenses,
  packagesFromLicensesFile,
} from "./lib/package-licenses.mjs";
import { addIdentifiers } from "./lib/entry-identifiers.mjs";
import {
  addPluginNames,
  buildFolderPlugin,
  pluginZip,
} from "./lib/plugin-marketplace.mjs";
import { openAiSubmissionZip } from "./lib/openai-submission.mjs";
import {
  readFiles,
  readSkillPackages,
  skillPackageZip,
} from "./lib/skill-packages.mjs";
import { applyServerCheck } from "./lib/server-checks.mjs";
import {
  applyRepoStats,
  repoStatsFromSignalsFile,
} from "./lib/source-repo-signals-file.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const contentRoot = path.join(repoRoot, "content");
const generatedDir = path.join(repoRoot, "apps/web/src/generated");
const publicDir = path.join(repoRoot, "apps/web/public");
const publicDataDir = path.join(publicDir, "data");
const entryDataDir = path.join(publicDataDir, "entries");
const raycastDetailDir = path.join(publicDataDir, "raycast");
const siteStatsFile = path.join(generatedDir, "site-stats.json");
const atlasRegistryFile = path.join(generatedDir, "atlas-registry.json");
const atlasRegistryMetadataFile = path.join(
  generatedDir,
  "atlas-registry.meta.json",
);
// A deploy build names the file scripts/fetch-source-repo-signals.mjs wrote
// from the site's D1 signals. Without it (every local and pull request build,
// and the committed artifacts) entries carry no stars.
const SOURCE_REPO_SIGNALS_FILE = process.env.SOURCE_REPO_SIGNALS_FILE || "";
// Likewise the file scripts/fetch-package-licenses.mjs wrote from npm and PyPI.
const PACKAGE_LICENSES_FILE = process.env.PACKAGE_LICENSES_FILE || "";
// What the listed MCP servers answered when they were last started, from
// scripts/fetch-server-checks.mjs. Only a deploy build has it, too.
const SERVER_CHECKS_FILE = process.env.SERVER_CHECKS_FILE || "";
const buildLockDir = path.join(repoRoot, ".build-content-index.lock");
const categories = categorySpec.categoryOrder.filter((category) =>
  fs.existsSync(path.join(contentRoot, category)),
);

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function withBuildLock(callback) {
  const staleAfterMs = 10 * 60 * 1000;
  const startedAt = Date.now();

  while (true) {
    try {
      fs.mkdirSync(buildLockDir);
      fs.writeFileSync(
        path.join(buildLockDir, "owner.json"),
        `${JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }, null, 2)}\n`,
      );

      try {
        return await callback();
      } finally {
        fs.rmSync(buildLockDir, { recursive: true, force: true });
      }
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;

      let lockIsStale = false;
      try {
        const stats = fs.statSync(buildLockDir);
        lockIsStale = Date.now() - stats.mtimeMs > staleAfterMs;
      } catch {
        lockIsStale = true;
      }

      if (lockIsStale) {
        fs.rmSync(buildLockDir, { recursive: true, force: true });
        continue;
      }

      if (Date.now() - startedAt > staleAfterMs) {
        throw new Error("Timed out waiting for build-content-index lock");
      }

      await sleep(250);
    }
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function resetGeneratedJsonDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  ensureDir(dir);
}

function writeFileIfChanged(filePath, content) {
  if (fs.existsSync(filePath)) {
    const current = fs.readFileSync(filePath, "utf8");
    if (current === content) return false;
  }

  const tempFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempFile, content);
  fs.renameSync(tempFile, filePath);
  return true;
}

function writeJsonFile(filePath, value) {
  ensureDir(path.dirname(filePath));
  return writeFileIfChanged(filePath, `${JSON.stringify(value)}\n`);
}

// The files that the Worker holds as text while it runs, 10 MB in all
// (apps/web/src/lib/registry-bundled-artifacts.server.ts). It gets ASCII copies: V8
// takes one byte for each character of a text, but two if a single one does not fit.
const BUNDLED_ARTIFACTS = new Set([
  "directory-index.json",
  "registry-manifest.json",
  "relation-graph.json",
  "search-index.json",
]);

function writeAsciiJsonFile(filePath, value) {
  ensureDir(path.dirname(filePath));
  const text = JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return writeFileIfChanged(filePath, `${text}\n`);
}

async function writePrettierJsonFile(filePath, value) {
  ensureDir(path.dirname(filePath));
  const options = (await prettier.resolveConfig(filePath)) ?? {};
  const formatted = await prettier.format(
    `${JSON.stringify(value, null, 2)}\n`,
    {
      ...options,
      parser: "json",
    },
  );
  return writeFileIfChanged(filePath, formatted);
}

function writeTextFile(filePath, value) {
  ensureDir(path.dirname(filePath));
  return writeFileIfChanged(
    filePath,
    value.endsWith("\n") ? value : `${value}\n`,
  );
}

function loadGitContentUpdatedAt() {
  try {
    const output = execFileSync(
      "git",
      ["log", "--format=@@heyclaude:%cI", "--name-only", "--", "content"],
      {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        // The full log grows with every content commit. Past Node's 1 MiB default this call throws, and the catch
        // below would quietly date every entry by dateAdded.
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    return parseGitContentUpdatedAt(output);
  } catch {
    // Keep registry generation usable outside a Git checkout.
    return new Map();
  }
}

function loadSourceRepoSignals() {
  if (!SOURCE_REPO_SIGNALS_FILE) return new Map();
  try {
    const stats = repoStatsFromSignalsFile(
      JSON.parse(fs.readFileSync(SOURCE_REPO_SIGNALS_FILE, "utf8")),
    );
    console.log(`Source repo signals: ${stats.size} repos`);
    return stats;
  } catch (error) {
    // Stars are optional; a missing or unreadable file must not fail a build.
    console.warn(`Source repo signals unavailable: ${error.message}`);
    return new Map();
  }
}

function loadPackageLicenses() {
  if (!PACKAGE_LICENSES_FILE) return new Map();
  try {
    const packages = packagesFromLicensesFile(
      JSON.parse(fs.readFileSync(PACKAGE_LICENSES_FILE, "utf8")),
    );
    console.log(`Package licenses: ${packages.size} packages`);
    return packages;
  } catch (error) {
    // Licenses are optional; a missing or unreadable file must not fail a build.
    console.warn(`Package licenses unavailable: ${error.message}`);
    return new Map();
  }
}

function loadServerChecks() {
  if (!SERVER_CHECKS_FILE) return undefined;
  try {
    const file = JSON.parse(fs.readFileSync(SERVER_CHECKS_FILE, "utf8"));
    console.log(`Server checks: ${Object.keys(file.checks).length} servers`);
    return file;
  } catch (error) {
    console.warn(`Server checks unavailable: ${error.message}`);
    return undefined;
  }
}

/** Replace `dirs` of the public folder with `files`, so nothing stale stays. */
function publishFiles(dirs, files) {
  for (const dir of dirs) {
    fs.rmSync(path.join(publicDir, dir), { recursive: true, force: true });
  }
  for (const file of files) {
    const target = path.join(publicDir, file.path);
    ensureDir(path.dirname(target));
    fs.writeFileSync(target, file.data);
  }
}

/**
 * Write the packages the site hosts: our plugin, the ZIP of each skill, and the
 * MCP ones.
 */
function publishDownloads(skillPackages) {
  const mcpDir = path.join(contentRoot, "mcp");
  const plugin = readFiles(path.join(repoRoot, "integrations/plugin"));
  publishFiles(
    ["downloads"],
    [
      {
        path: "downloads/heyclaude-plugin.zip",
        data: pluginZip(buildFolderPlugin(plugin)),
      },
      {
        path: "downloads/heyclaude-plugin-for-openai.zip",
        data: openAiSubmissionZip(plugin),
      },
      ...skillPackages.map((skill) => ({
        path: `downloads/skills/${skill.slug}.zip`,
        data: skillPackageZip(skill),
      })),
      ...fs
        .readdirSync(mcpDir)
        .filter((fileName) => fileName.endsWith(".mcpb"))
        .map((fileName) => ({
          path: `downloads/mcp/${fileName}`,
          data: fs.readFileSync(path.join(mcpDir, fileName)),
        })),
    ],
  );
}

/**
 * Write the files that let `npx skills add <page address>` install a skill:
 * from its package folder, or from the instructions on its page.
 */
function publishSkillInstalls(skillPackages, entries) {
  publishFiles(
    ["entry", ".well-known/agent-skills"],
    agentSkillFiles(pageInstalledSkills(skillPackages, entries)),
  );
}

async function main() {
  ensureDir(generatedDir);
  ensureDir(publicDataDir);
  const skillPackages = readSkillPackages(path.join(contentRoot, "skills"));
  publishDownloads(skillPackages);

  const entries = [];
  const gitContentUpdatedAt = loadGitContentUpdatedAt();
  const sourceRepoSignals = loadSourceRepoSignals();
  const packageLicenses = loadPackageLicenses();
  const serverChecks = loadServerChecks();

  for (const category of categories) {
    const categoryDir = path.join(contentRoot, category);
    const files = fs
      .readdirSync(categoryDir)
      .filter((fileName) => fileName.endsWith(".mdx"))
      .sort();

    for (const fileName of files) {
      const filePath = path.join(categoryDir, fileName);
      const source = fs.readFileSync(filePath, "utf8");
      const entry = buildContentEntryFromMdx({
        category,
        fileName,
        filePath,
        source,
        repoRoot,
        contentRoot,
        // The checksum of the package publishDownloads wrote.
        getLocalDownloadSha256(localDownloadPath) {
          const published = path.join(
            publicDir,
            "downloads",
            path.relative(contentRoot, localDownloadPath),
          );
          return fs.existsSync(published) ? sha256File(published) : null;
        },
      });
      entry.contentUpdatedAt = entryContentUpdatedAt(
        entry,
        gitContentUpdatedAt.get(path.relative(repoRoot, filePath)),
      );
      entries.push(entry);
    }
  }

  publishSkillInstalls(skillPackages, entries);
  addPluginNames(
    entries,
    JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, ".claude-plugin/marketplace.json"),
        "utf8",
      ),
    ),
  );

  addIdentifiers(entries);
  for (const entry of entries) {
    const licenses = entryPackageLicenses(entry, packageLicenses);
    if (licenses.length) entry.packageLicenses = licenses;
    applyServerCheck(entry, serverChecks);

    const githubRepo = parseGitHubRepo(entry.repoUrl);
    if (!githubRepo) continue;

    const stats = sourceRepoSignals.get(githubRepo.key.toLowerCase());
    if (!stats) continue;

    applyRepoStats(entry, stats, dependsOnRepo(entry));
  }

  entries.sort((left, right) => left.title.localeCompare(right.title));

  resetGeneratedJsonDir(entryDataDir);
  fs.rmSync(path.join(publicDataDir, "llms"), { recursive: true, force: true });
  fs.rmSync(path.join(publicDataDir, "llms-full.txt"), { force: true });
  resetGeneratedJsonDir(raycastDetailDir);

  const artifactFiles = buildRegistryArtifactSet(entries, {
    siteUrl: "https://heyclau.de",
    siteName: "HeyClaude",
    siteDescription:
      "The Claude directory for agents, MCP servers, skills, plugins, commands, hooks, rules, guides, collections, and statuslines.",
  });
  const artifactResults = artifactFiles.map((file) => {
    const outputPath = artifactOutputPath(file.path, publicDataDir);
    const wrote =
      file.type === "json"
        ? writeJsonFile(outputPath, file.value)
        : writeTextFile(outputPath, file.value);
    if (BUNDLED_ARTIFACTS.has(file.path))
      writeAsciiJsonFile(
        path.join(generatedDir, "bundled", file.path),
        file.value,
      );
    return { ...file, wrote, outputPath };
  });

  const siteStatsPayload = {
    directoryRepo: DEFAULT_DIRECTORY_REPO_URL,
    githubStars: /^\d+$/.test(process.env.DIRECTORY_STARS ?? "")
      ? Number(process.env.DIRECTORY_STARS)
      : null,
    githubForks: null,
    repoUpdatedAt: null,
  };
  const wroteSiteStats = writeFileIfChanged(
    siteStatsFile,
    `${JSON.stringify(siteStatsPayload, null, 2)}\n`,
  );
  const directoryIndexArtifact = artifactFiles.find(
    (file) => file.path === "directory-index.json",
  );
  const changelogArtifact = artifactFiles.find(
    (file) => file.path === "registry-changelog.json",
  );
  const atlasRegistryPayload = {
    schemaVersion: 1,
    generatedAt:
      directoryIndexArtifact?.value?.generatedAt ?? new Date().toISOString(),
    artifactContracts: artifactResults
      .filter((file) => !file.path.startsWith("entries/"))
      .filter((file) => !file.path.startsWith("llms/"))
      .filter((file) => !file.path.startsWith("raycast/"))
      .filter((file) => !file.path.startsWith("skill-adapters/"))
      .map((file) => ({
        path: `/data/${file.path}`,
        bytes: fs.statSync(file.outputPath).size,
        sha256: crypto
          .createHash("sha256")
          .update(fs.readFileSync(file.outputPath))
          .digest("hex"),
        builtAt:
          directoryIndexArtifact?.value?.generatedAt ??
          new Date().toISOString(),
      })),
    entries: entries.map(pickAtlasEntry),
    changelog: (changelogArtifact?.value?.entries ?? [])
      .slice(0, 25)
      .map((entry) => ({
        category: entry.category,
        slug: entry.slug,
        title: entry.title,
        dateAdded: entry.dateAdded,
        type: entry.type,
        artifactHash: entry.artifactHash,
      })),
  };
  const wroteAtlasRegistry = await writePrettierJsonFile(
    atlasRegistryFile,
    atlasRegistryPayload,
  );
  const { schemaVersion, generatedAt, artifactContracts, changelog } =
    atlasRegistryPayload;
  const wroteAtlasRegistryMetadata = await writePrettierJsonFile(
    atlasRegistryMetadataFile,
    { schemaVersion, generatedAt, artifactContracts, changelog },
  );
  resetGeneratedJsonDir(path.join(publicDataDir, "entry-context"));
  execFileSync(
    process.execPath,
    ["--import", "tsx", path.join(scriptDir, "generate-web-page-data.mts")],
    { cwd: repoRoot, stdio: "inherit" },
  );
  for (const result of artifactResults.filter(
    (file) => !file.path.includes("/"),
  )) {
    console.log(
      `${result.wrote ? "Wrote" : "Unchanged"} ${path.relative(repoRoot, result.outputPath)}`,
    );
  }
  console.log(
    `Wrote ${artifactResults.filter((file) => file.path.startsWith("entries/")).length} entry detail files to ${path.relative(repoRoot, entryDataDir)}`,
  );
  console.log(
    `Wrote ${artifactResults.filter((file) => file.path.startsWith("raycast/")).length} Raycast detail files to ${path.relative(repoRoot, raycastDetailDir)}`,
  );
  console.log(
    `${wroteSiteStats ? "Wrote" : "Unchanged"} ${path.relative(repoRoot, siteStatsFile)}`,
  );
  console.log(
    `${wroteAtlasRegistry ? "Wrote" : "Unchanged"} ${path.relative(repoRoot, atlasRegistryFile)}`,
  );
  console.log(
    `${wroteAtlasRegistryMetadata ? "Wrote" : "Unchanged"} ${path.relative(repoRoot, atlasRegistryMetadataFile)}`,
  );
}

await withBuildLock(main);
