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

import { pickAtlasEntry } from "./lib/atlas-entry.mjs";
import { artifactOutputPath } from "./lib/artifact-output-path.mjs";
import { parseGitContentUpdatedAt } from "./lib/git-content-updated-at.mjs";
import { entryRepoStatsEntry, pickRepoStats } from "./lib/entry-repo-stats.mjs";
import { repoStatsFromSignalsFile } from "./lib/source-repo-signals-file.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const contentRoot = path.join(repoRoot, "content");
const generatedDir = path.join(repoRoot, "apps/web/src/generated");
const publicDataDir = path.join(repoRoot, "apps/web/public/data");
const entryDataDir = path.join(publicDataDir, "entries");
const raycastDetailDir = path.join(publicDataDir, "raycast");
const siteStatsFile = path.join(generatedDir, "site-stats.json");
const atlasRegistryFile = path.join(generatedDir, "atlas-registry.json");
const atlasRegistryMetadataFile = path.join(
  generatedDir,
  "atlas-registry.meta.json",
);
const skillsDownloadsDir = path.join(
  repoRoot,
  "apps/web/public/downloads/skills",
);
const mcpDownloadsDir = path.join(repoRoot, "apps/web/public/downloads/mcp");
const ENABLE_GITHUB_REPO_STATS = process.env.ENABLE_GITHUB_REPO_STATS === "1";
// A deploy build names the file scripts/fetch-source-repo-signals.mjs wrote
// from the site's D1 signals. Without it (every local and pull request build,
// and the committed artifacts) entries carry no stars.
const SOURCE_REPO_SIGNALS_FILE = process.env.SOURCE_REPO_SIGNALS_FILE || "";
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

async function fetchGitHubRepoStats(repo) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}`,
    {
      headers,
    },
  );

  if (!response.ok) {
    const fallback = await fetchShieldsStars(repo);
    if (fallback !== null) {
      return {
        stars: fallback,
        forks: undefined,
        updatedAt: undefined,
      };
    }

    throw new Error(`GitHub API ${response.status} for ${repo.key}`);
  }

  const data = await response.json();
  return {
    stars:
      typeof data.stargazers_count === "number"
        ? data.stargazers_count
        : undefined,
    forks: typeof data.forks_count === "number" ? data.forks_count : undefined,
    updatedAt:
      typeof data.updated_at === "string" ? data.updated_at : undefined,
  };
}

async function fetchShieldsStars(repo) {
  try {
    const response = await fetch(
      `https://img.shields.io/github/stars/${repo.owner}/${repo.repo}.json`,
    );

    if (!response.ok) return null;
    const data = await response.json();
    const value = parseAbbreviatedCount(data.value ?? data.message);

    return value;
  } catch {
    return null;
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
      { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    return parseGitContentUpdatedAt(output);
  } catch {
    // Keep registry generation usable outside a Git checkout.
    return new Map();
  }
}

function loadExistingEntryRepoStats() {
  const values = new Map();
  if (!fs.existsSync(entryDataDir)) return values;

  for (const category of fs.readdirSync(entryDataDir)) {
    const categoryDir = path.join(entryDataDir, category);
    if (!fs.statSync(categoryDir).isDirectory()) continue;

    for (const fileName of fs.readdirSync(categoryDir)) {
      if (!fileName.endsWith(".json")) continue;

      try {
        const payload = JSON.parse(
          fs.readFileSync(path.join(categoryDir, fileName), "utf8"),
        );
        const statsEntry = entryRepoStatsEntry(payload);
        if (statsEntry) values.set(statsEntry[0], statsEntry[1]);
      } catch {
        // Regeneration should not fail just because a stale artifact is invalid.
      }
    }
  }

  return values;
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

function loadExistingSiteStats() {
  if (!fs.existsSync(siteStatsFile)) return null;

  try {
    return pickRepoStats(JSON.parse(fs.readFileSync(siteStatsFile, "utf8")));
  } catch {
    return null;
  }
}

function copyFileIfChanged(sourcePath, destPath) {
  const source = fs.readFileSync(sourcePath);
  if (fs.existsSync(destPath)) {
    const current = fs.readFileSync(destPath);
    if (Buffer.compare(source, current) === 0) return false;
  }

  fs.writeFileSync(destPath, source);
  return true;
}

function syncDownloadPackages(category, extension, downloadsDir) {
  const sourceDir = path.join(contentRoot, category);
  const sourceNames = new Set(
    fs
      .readdirSync(sourceDir)
      .filter((fileName) => fileName.endsWith(extension)),
  );
  ensureDir(downloadsDir);

  for (const fileName of sourceNames) {
    copyFileIfChanged(
      path.join(sourceDir, fileName),
      path.join(downloadsDir, fileName),
    );
  }
  for (const file of fs.readdirSync(downloadsDir, { withFileTypes: true })) {
    if (
      file.isFile() &&
      file.name.endsWith(extension) &&
      !sourceNames.has(file.name)
    ) {
      fs.unlinkSync(path.join(downloadsDir, file.name));
    }
  }
}

async function main() {
  ensureDir(generatedDir);
  ensureDir(publicDataDir);
  syncDownloadPackages("skills", ".zip", skillsDownloadsDir);
  syncDownloadPackages("mcp", ".mcpb", mcpDownloadsDir);

  const entries = [];
  const repoStats = new Map();
  const reposToFetch = new Map();
  const directoryRepo = parseGitHubRepo(DEFAULT_DIRECTORY_REPO_URL);
  const gitContentUpdatedAt = loadGitContentUpdatedAt();
  const existingEntryRepoStats = ENABLE_GITHUB_REPO_STATS
    ? loadExistingEntryRepoStats()
    : new Map();
  const existingSiteStats = ENABLE_GITHUB_REPO_STATS
    ? loadExistingSiteStats()
    : null;
  const sourceRepoSignals = loadSourceRepoSignals();

  if (directoryRepo) {
    reposToFetch.set(directoryRepo.key, directoryRepo);
  }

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
        getLocalDownloadSha256(localDownloadPath) {
          return fs.existsSync(localDownloadPath)
            ? sha256File(localDownloadPath)
            : null;
        },
      });
      entry.contentUpdatedAt =
        entry.contentUpdatedAt ||
        gitContentUpdatedAt.get(path.relative(repoRoot, filePath)) ||
        entry.dateAdded;
      const githubRepo = parseGitHubRepo(entry.repoUrl);

      if (githubRepo) {
        reposToFetch.set(githubRepo.key, githubRepo);
      }

      entries.push(entry);
    }
  }

  if (ENABLE_GITHUB_REPO_STATS) {
    await Promise.all(
      [...reposToFetch.values()].map(async (repo) => {
        try {
          repoStats.set(repo.key, await fetchGitHubRepoStats(repo));
        } catch (error) {
          console.warn(
            `Could not fetch GitHub stats for ${repo.key}: ${error.message}`,
          );
        }
      }),
    );
  }

  for (const entry of entries) {
    const githubRepo = parseGitHubRepo(entry.repoUrl);
    if (!githubRepo) continue;

    const stats =
      repoStats.get(githubRepo.key) ??
      sourceRepoSignals.get(githubRepo.key.toLowerCase());
    const existingStats = existingEntryRepoStats.get(
      `${entry.category}:${entry.slug}`,
    );
    if (!stats && !existingStats) continue;

    entry.githubStars = stats?.stars ?? existingStats?.stars ?? null;
    entry.githubForks = stats?.forks ?? existingStats?.forks ?? null;
    entry.repoUpdatedAt = stats?.updatedAt ?? existingStats?.updatedAt ?? null;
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
      "The Claude directory for agents, MCP servers, skills, commands, hooks, rules, guides, collections, and statuslines.",
  });
  const artifactResults = artifactFiles.map((file) => {
    const outputPath = artifactOutputPath(file.path, publicDataDir);
    const wrote =
      file.type === "json"
        ? writeJsonFile(outputPath, file.value)
        : writeTextFile(outputPath, file.value);
    return { ...file, wrote, outputPath };
  });

  const directoryStats = directoryRepo
    ? repoStats.get(directoryRepo.key)
    : null;
  const siteStatsPayload = {
    directoryRepo: DEFAULT_DIRECTORY_REPO_URL,
    githubStars:
      directoryStats?.stars ??
      (/^\d+$/.test(process.env.DIRECTORY_STARS ?? "")
        ? Number(process.env.DIRECTORY_STARS)
        : (existingSiteStats?.stars ?? null)),
    githubForks: directoryStats?.forks ?? existingSiteStats?.forks ?? null,
    repoUpdatedAt:
      directoryStats?.updatedAt ?? existingSiteStats?.updatedAt ?? null,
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
