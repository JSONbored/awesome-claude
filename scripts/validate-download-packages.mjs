import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";

import {
  isFirstPartyPackage,
  isLocalDownloadUrl,
  normalizeDownloadUrl,
} from "./lib/download-package-url.mjs";
import {
  readSkillPackages,
  skillPackageProblems,
} from "./lib/skill-packages.mjs";

const repoRoot = process.cwd();
const contentRoot = path.join(repoRoot, "content");
const failures = [];
const warnings = [];

function unzipList(archivePath) {
  try {
    const output = execFileSync("unzip", ["-Z1", archivePath], {
      encoding: "utf8",
    });
    return output
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    warnings.push(
      `Could not inspect archive contents with unzip: ${path.relative(repoRoot, archivePath)}`,
    );
    return [];
  }
}

function validateMcpArchive(filePath, entry) {
  const names = unzipList(filePath);
  if (!names.length) return;

  const invalidPath = names.find(
    (name) =>
      name.startsWith("/") || name.includes("..") || name.includes("\\"),
  );
  if (invalidPath) {
    failures.push(`${entry}: unsafe archive path detected (${invalidPath})`);
  }

  const required = [
    "manifest.json",
    "package.json",
    "README.md",
    "server/index.js",
  ];
  for (const requiredPath of required) {
    if (!names.includes(requiredPath)) {
      failures.push(`${entry}: missing required MCPB file (${requiredPath})`);
    }
  }

  const allowedExtensions = new Set([".md", ".json", ".js"]);
  const disallowed = names.find((name) => {
    const ext = path.extname(name).toLowerCase();
    return ext && !allowedExtensions.has(ext);
  });

  if (disallowed) {
    failures.push(`${entry}: unexpected MCPB file extension (${disallowed})`);
  }
}

let skillPackages = new Map();
try {
  skillPackages = new Map(
    readSkillPackages(path.join(contentRoot, "skills")).map((skillPackage) => [
      skillPackage.slug,
      skillPackage,
    ]),
  );
} catch (error) {
  failures.push(`skills: ${error.message}`);
}
const offeredSkills = new Set();

for (const category of ["skills", "mcp"]) {
  const categoryDir = path.join(contentRoot, category);
  if (!fs.existsSync(categoryDir)) continue;

  for (const fileName of fs.readdirSync(categoryDir)) {
    if (!fileName.endsWith(".mdx")) continue;
    const filePath = path.join(categoryDir, fileName);
    const entry = `${category}/${fileName}`;
    const parsed = parseSafeFrontmatter(fs.readFileSync(filePath, "utf8"));
    const data = parsed.data ?? {};
    const downloadUrl = normalizeDownloadUrl(data.downloadUrl);

    if (!downloadUrl) continue;

    const firstPartyPackage = isFirstPartyPackage(data);

    if (category === "skills" && !downloadUrl.endsWith(".zip")) {
      failures.push(`${entry}: skills downloadUrl must end with .zip`);
    }

    if (category === "mcp" && !downloadUrl.endsWith(".mcpb")) {
      failures.push(`${entry}: mcp downloadUrl must end with .mcpb`);
    }

    if (!isLocalDownloadUrl(downloadUrl)) continue;

    if (!firstPartyPackage) {
      failures.push(
        `${entry}: local /downloads hosting requires packageVerified: true`,
      );
      continue;
    }

    if (category === "skills") {
      const slug = path.basename(fileName, ".mdx");
      if (downloadUrl !== `/downloads/skills/${slug}.zip`) {
        failures.push(
          `${entry}: skills local downloadUrl must be /downloads/skills/${slug}.zip`,
        );
      } else if (!skillPackages.has(slug)) {
        failures.push(
          `${entry}: package folder is missing (content/skills/${slug}/)`,
        );
      }
      offeredSkills.add(slug);
      continue;
    }

    if (!downloadUrl.startsWith("/downloads/mcp/")) {
      failures.push(
        `${entry}: mcp local downloadUrl must use /downloads/mcp/...`,
      );
      continue;
    }

    const sourceArchive = path.join(
      contentRoot,
      category,
      path.basename(downloadUrl),
    );
    if (!fs.existsSync(sourceArchive)) {
      failures.push(
        `${entry}: referenced local package file is missing (${path.relative(repoRoot, sourceArchive)})`,
      );
      continue;
    }

    const stat = fs.statSync(sourceArchive);
    if (stat.size > 5 * 1024 * 1024) {
      failures.push(
        `${entry}: package exceeds 5MB limit (${Math.round(stat.size / 1024)}KB)`,
      );
      continue;
    }

    validateMcpArchive(sourceArchive, entry);
  }
}

for (const [slug, skillPackage] of skillPackages) {
  const problems = skillPackageProblems(skillPackage);
  if (!offeredSkills.has(slug)) problems.push("no entry offers this package");
  for (const problem of problems) failures.push(`skills/${slug}/: ${problem}`);
}

if (warnings.length > 0) {
  console.log(`Warnings (${warnings.length}):`);
  for (const warning of warnings) console.log(`- ${warning}`);
}

if (failures.length > 0) {
  console.error(`Failures (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Package download validation passed.");
