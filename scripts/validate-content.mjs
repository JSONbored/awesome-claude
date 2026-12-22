import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  CATEGORY_SCHEMAS,
  claudeJsonBlocks,
  FORBIDDEN_CONTENT_FIELDS,
  inferSectionBooleans,
  inferStructuredFields,
  mcpConfigErrors,
  normalizeBody,
  validateEntry,
} from "@heyclaude/registry/content-schema";
import { parseSafeFrontmatter } from "@heyclaude/registry/frontmatter";
import { skillPageInstallCommand } from "@heyclaude/registry/presentation";

import { pageSkillPackage } from "./lib/agent-skills-index.mjs";
import { duplicateTopLevelFrontmatterKeys } from "./lib/frontmatter-dupe-keys.mjs";
import { findPredictableSharedTmpDebugPaths } from "./lib/shared-tmp-debug-paths.mjs";
import { parseSelectedCategories } from "./lib/selected-categories.mjs";
import { skillPackageProblems } from "./lib/skill-packages.mjs";

const repoRoot = process.cwd();
const contentRoot = path.join(repoRoot, "content");
const strictRecommended = process.argv.includes("--strict-recommended");
const selectedCategories = parseSelectedCategories(process.argv.slice(2));

const failures = [];
const warnings = [];
let filesChecked = 0;
const bashScriptLanguages = new Set(["bash", "sh", "shell"]);
// The shortest skill made from a page has about 320 words. Far fewer means the
// entry describes a skill that lives elsewhere.
const MIN_PAGE_SKILL_WORDS = 150;
const oldBrandOrDomainPattern = new RegExp(
  `${["claude", "pro"].join("")}\\.directory|${[
    "Claude",
    " Pro ",
    "Directory",
  ].join("")}`,
  "i",
);

/** What keeps a skill from installing from its page, as messages. */
function pageSkillProblems(entry) {
  // A page that sends readers to another source describes a skill kept there.
  const elsewhere =
    /\bnpx\s+(?:(?:-y|--yes)\s+)?skills(?:@\S+)?\s+add\s+(?!https:\/\/heyclau\.de\/)\S+/.exec(
      `${entry.usageSnippet ?? ""}\n${entry.body}`,
    )?.[0];
  if (elsewhere) {
    return [
      `the page installs the skill with another command (${elsewhere}); give that one as installCommand`,
    ];
  }
  const skill = pageSkillPackage(entry);
  const words = String(skill.files[0].data).split(/\s+/).length;
  return words < MIN_PAGE_SKILL_WORDS
    ? [
        "a skill that installs from its page needs its instructions there; for one kept elsewhere, installCommand must get it from its source",
      ]
    : skillPackageProblems(skill);
}

function checkBashSyntax(scriptBody) {
  const result = spawnSync("bash", ["--noprofile", "--norc", "-n", "-s"], {
    input: scriptBody,
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 5000,
  });

  if (result.error) {
    return {
      ok: false,
      detail: result.error.message,
    };
  }

  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || "")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-1)[0];
    return {
      ok: false,
      detail: detail || `bash -n exited with status ${result.status}`,
    };
  }

  return { ok: true };
}

for (const category of Object.keys(CATEGORY_SCHEMAS)) {
  if (selectedCategories.size > 0 && !selectedCategories.has(category)) {
    continue;
  }

  const categoryDir = path.join(contentRoot, category);
  if (!fs.existsSync(categoryDir)) continue;

  for (const fileName of fs.readdirSync(categoryDir)) {
    if (!fileName.endsWith(".mdx")) continue;

    filesChecked += 1;

    const filePath = path.join(categoryDir, fileName);
    const source = fs.readFileSync(filePath, "utf8");
    const entry = `${category}/${fileName}`;

    const dupeFrontmatterKeys = duplicateTopLevelFrontmatterKeys(source);
    if (dupeFrontmatterKeys.length > 0) {
      failures.push(
        `${entry}: duplicate frontmatter keys -> ${dupeFrontmatterKeys.join(", ")} (the site build's YAML parser rejects duplicate mapping keys and the deploy fails)`,
      );
      continue;
    }

    const parsed = parseSafeFrontmatter(source);
    const normalizedBody = normalizeBody(parsed.content, category);
    const inferred = inferStructuredFields(
      parsed.data,
      normalizedBody,
      category,
    );
    const validation = validateEntry(category, parsed.data, inferred);
    const sectionFlags = inferSectionBooleans(normalizedBody);
    const scriptBody = String(
      parsed.data.scriptBody ?? inferred.scriptBody ?? "",
    );
    const scriptLanguage = String(
      parsed.data.scriptLanguage ?? inferred.scriptLanguage ?? "",
    )
      .trim()
      .toLowerCase();

    if (!normalizedBody.trim()) {
      failures.push(`${entry}: metadata-only content is not allowed`);
    }

    if (oldBrandOrDomainPattern.test(source)) {
      failures.push(`${entry}: old brand/domain references are not allowed`);
    }

    if (/\[Script content from first example\]/.test(source)) {
      failures.push(`${entry}: placeholder script marker is not allowed`);
    }

    if (validation.missingRequired.length > 0) {
      failures.push(
        `${entry}: missing required fields -> ${validation.missingRequired.join(", ")}`,
      );
    }

    if (validation.missingRecommended.length > 0) {
      const message = `${entry}: missing recommended fields -> ${validation.missingRecommended.join(", ")}`;
      if (strictRecommended) {
        failures.push(message);
      } else {
        warnings.push(message);
      }
    }

    if (validation.enumErrors?.length) {
      failures.push(`${entry}: ${validation.enumErrors.join("; ")}`);
    }

    if (validation.semanticErrors?.length) {
      failures.push(`${entry}: ${validation.semanticErrors.join("; ")}`);
    }

    if (category === "mcp") {
      for (const block of claudeJsonBlocks(normalizedBody)) {
        for (const error of mcpConfigErrors(block))
          failures.push(`${entry}: a JSON block of the page: ${error}`);
      }
    }

    if (scriptBody.trim() && bashScriptLanguages.has(scriptLanguage)) {
      const syntax = checkBashSyntax(scriptBody);
      if (!syntax.ok) {
        failures.push(
          `${entry}: scriptBody failed bash syntax check -> ${syntax.detail}`,
        );
      }
      const predictableTmpDebugPaths =
        findPredictableSharedTmpDebugPaths(scriptBody);
      if (predictableTmpDebugPaths.length) {
        failures.push(
          `${entry}: scriptBody uses predictable shared /tmp debug log path -> ${predictableTmpDebugPaths.join(", ")}`,
        );
      }
    }

    for (const field of FORBIDDEN_CONTENT_FIELDS) {
      if (parsed.data[field] !== undefined) {
        failures.push(`${entry}: forbidden field present -> ${field}`);
      }
    }

    const fileSlug = path.basename(fileName, ".mdx");
    if (parsed.data.slug && String(parsed.data.slug) !== fileSlug) {
      failures.push(
        `${entry}: slug must match the file name (slug="${parsed.data.slug}")`,
      );
    }

    if (
      parsed.data.category &&
      String(parsed.data.category).trim() !== category
    ) {
      failures.push(
        `${entry}: category mismatch (frontmatter="${String(parsed.data.category).trim()}" folder="${category}")`,
      );
    }

    if (
      category === "guides" &&
      parsed.data.copySnippet &&
      String(parsed.data.copySnippet).trim()
    ) {
      failures.push(`${entry}: guides must not include copySnippet`);
    }

    if (
      category === "collections" &&
      parsed.data.copySnippet &&
      String(parsed.data.copySnippet).trim()
    ) {
      failures.push(`${entry}: collections must not include copySnippet`);
    }

    // Stale false booleans with a matching markdown section are inconsistent
    // metadata, but they are not structural schema failures. Keep them as
    // warnings so registry PRs that enable the content_config lane are not
    // blocked on unrelated historical frontmatter drift (#5479/#5480 CI).
    if (
      parsed.data.hasPrerequisites === false &&
      sectionFlags.hasPrerequisites
    ) {
      warnings.push(
        `${entry}: hasPrerequisites=false but Prerequisites section exists`,
      );
    }

    if (
      parsed.data.hasTroubleshooting === false &&
      sectionFlags.hasTroubleshooting
    ) {
      warnings.push(
        `${entry}: hasTroubleshooting=false but Troubleshooting section exists`,
      );
    }

    const downloadUrl = String(parsed.data.downloadUrl ?? "").trim();
    if (downloadUrl) {
      const localDownload = downloadUrl.startsWith("/downloads/");
      if (category === "skills" && !downloadUrl.endsWith(".zip")) {
        failures.push(`${entry}: skills downloadUrl must end with .zip`);
      }
      if (category === "mcp" && !downloadUrl.endsWith(".mcpb")) {
        failures.push(`${entry}: mcp downloadUrl must end with .mcpb`);
      }
      if (localDownload && parsed.data.packageVerified !== true) {
        failures.push(
          `${entry}: local /downloads package must set packageVerified: true`,
        );
      }
      if (category === "skills" && localDownload) {
        const skillMd = `${path.basename(downloadUrl, ".zip")}/SKILL.md`;
        if (!fs.existsSync(path.join(categoryDir, skillMd))) {
          failures.push(
            `${entry}: the package it offers is missing (content/skills/${skillMd})`,
          );
        }
      }
    } else if (
      category === "skills" &&
      inferred.installCommand === skillPageInstallCommand(parsed.data.slug)
    ) {
      for (const problem of pageSkillProblems({
        ...parsed.data,
        body: normalizedBody,
      })) {
        failures.push(`${entry}: ${problem}`);
      }
    }

    const retrievalSources = Array.isArray(parsed.data.retrievalSources)
      ? parsed.data.retrievalSources
          .map((value) => String(value).trim())
          .filter(Boolean)
      : [];

    for (const url of retrievalSources) {
      if (!/^https:\/\//i.test(url)) {
        failures.push(
          `${entry}: retrievalSources must use https URLs -> ${url}`,
        );
      }
    }

    if (category === "skills") {
      const skillType = String(
        parsed.data.skillType ?? inferred.skillType ?? "",
      )
        .trim()
        .toLowerCase();

      if (skillType === "capability-pack") {
        const requiredSections = [
          "## Knowledge Freshness",
          "## Retrieval Sources",
          "## Core Workflow",
          "## Capability Scope",
          "## Production Rules",
        ];
        for (const heading of requiredSections) {
          if (!normalizedBody.includes(heading)) {
            failures.push(
              `${entry}: capability-pack missing section -> ${heading}`,
            );
          }
        }
      }
    }
  }
}

console.log(`Validated ${filesChecked} content files.`);

if (selectedCategories.size > 0) {
  console.log(`Selected categories: ${[...selectedCategories].join(", ")}`);
}

if (warnings.length > 0) {
  console.log(`Warnings (${warnings.length}):`);
  for (const warning of warnings.slice(0, 50)) console.log(`- ${warning}`);
  if (warnings.length > 50) {
    console.log(`...and ${warnings.length - 50} more warnings`);
  }
}

if (failures.length > 0) {
  console.error(`Failures (${failures.length}):`);
  for (const failure of failures.slice(0, 100)) console.error(`- ${failure}`);
  if (failures.length > 100) {
    console.error(`...and ${failures.length - 100} more failures`);
  }
  process.exit(1);
}

console.log("Content validation passed.");
