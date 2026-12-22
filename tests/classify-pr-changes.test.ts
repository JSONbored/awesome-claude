import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { repoRoot } from "./helpers/registry-fixtures";

const tempDirs: string[] = [];

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function parseOutput(output: string) {
  return Object.fromEntries(
    output
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
}

function createFixtureRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "heyclaude-classify-"));
  tempDirs.push(cwd);

  git(cwd, ["init", "--initial-branch=main"]);
  git(cwd, ["config", "user.email", "test@example.com"]);
  git(cwd, ["config", "user.name", "Test User"]);
  git(cwd, ["config", "commit.gpgsign", "false"]);
  fs.writeFileSync(path.join(cwd, "README.md"), "# fixture\n");
  git(cwd, ["add", "README.md"]);
  git(cwd, ["commit", "-m", "init"]);

  return {
    cwd,
    baseSha: git(cwd, ["rev-parse", "HEAD"]),
  };
}

function runClassifier(
  cwd: string,
  baseSha: string,
  extraEnv: Record<string, string> = {},
) {
  const outputPath = path.join(cwd, "github-output.txt");
  execFileSync(
    "node",
    [path.join(repoRoot, "scripts/ci/classify-pr-changes.mjs")],
    {
      cwd,
      env: {
        ...process.env,
        BASE_REF: "",
        GITHUB_BASE_REF: "",
        HEAD_SHA: "",
        GITHUB_HEAD_REF: "contributor/source-entry",
        HEAD_REF: "contributor/source-entry",
        BASE_SHA: baseSha,
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_OUTPUT: outputPath,
        ...extraEnv,
      },
      encoding: "utf8",
    },
  );

  return parseOutput(fs.readFileSync(outputPath, "utf8"));
}

describe("PR change classifier", () => {
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { force: true, recursive: true });
    }
  });

  it("routes direct content entry PRs through the focused submission and registry artifact lanes", () => {
    const { cwd, baseSha } = createFixtureRepo();

    const contentDir = path.join(cwd, "content", "agents");
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, "example.mdx"),
      "---\ntitle: Example\n---\n",
    );
    git(cwd, ["add", "content/agents/example.mdx"]);
    git(cwd, ["commit", "-m", "add content entry"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs).toMatchObject({
      content: "true",
      content_agents: "true",
      direct_submission: "true",
      source_content_only: "true",
      readme_only: "false",
      registry: "true",
      raycast: "false",
      web: "false",
    });
  });

  it("routes README-only refresh PRs through registry contract validation without content review", () => {
    const { cwd, baseSha } = createFixtureRepo();

    fs.writeFileSync(path.join(cwd, "README.md"), "# refreshed\n");
    git(cwd, ["add", "README.md"]);
    git(cwd, ["commit", "-m", "refresh readme"]);

    const outputs = runClassifier(cwd, baseSha, {
      GITHUB_HEAD_REF: "automation/readme-refresh",
    });
    expect(outputs).toMatchObject({
      readme_only: "true",
      direct_submission: "false",
      source_content_only: "false",
      content: "false",
      registry: "true",
      docs: "true",
      web: "false",
      raycast: "false",
    });
  });

  it("routes dispatched README refresh validation as README-only", () => {
    const { cwd, baseSha } = createFixtureRepo();

    git(cwd, ["update-ref", "refs/remotes/origin/main", baseSha]);
    fs.writeFileSync(path.join(cwd, "README.md"), "# refreshed\n");
    git(cwd, ["add", "README.md"]);
    git(cwd, ["commit", "-m", "refresh readme"]);

    const outputs = runClassifier(cwd, baseSha, {
      FORCE_FULL_VALIDATION: "0",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_HEAD_REF: "",
      GITHUB_REF_NAME: "automation/readme-refresh",
      HEAD_REF: "",
    });
    expect(outputs).toMatchObject({
      full: "false",
      readme_only: "true",
      direct_submission: "false",
      source_content_only: "false",
      content: "false",
      registry: "true",
      ci: "false",
      docs: "true",
      web: "false",
      raycast: "false",
    });
  });

  it("forces full validation for dispatched README refresh content changes", () => {
    const { cwd, baseSha } = createFixtureRepo();

    git(cwd, ["update-ref", "refs/remotes/origin/main", baseSha]);
    const contentDir = path.join(cwd, "content", "agents");
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, "example.mdx"),
      "---\ntitle: Example\n---\n",
    );
    git(cwd, ["add", "content/agents/example.mdx"]);
    git(cwd, ["commit", "-m", "add content entry"]);

    const outputs = runClassifier(cwd, baseSha, {
      FORCE_FULL_VALIDATION: "0",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_HEAD_REF: "",
      GITHUB_REF_NAME: "automation/readme-refresh",
      HEAD_REF: "",
    });
    expect(outputs).toMatchObject({
      full: "true",
      readme_only: "false",
      direct_submission: "false",
      source_content_only: "false",
      content: "true",
      content_agents: "true",
      registry: "true",
      ci: "true",
      web: "true",
      raycast: "true",
    });
  });

  it("uses the current base ref and PR head SHA instead of stale merge refs", () => {
    const { cwd, baseSha } = createFixtureRepo();

    git(cwd, ["switch", "-c", "feature"]);
    const registryDir = path.join(cwd, "packages", "registry", "src");
    fs.mkdirSync(registryDir, { recursive: true });
    fs.writeFileSync(
      path.join(registryDir, "package-spec.js"),
      "export const packageSpec = {};\n",
    );
    git(cwd, ["add", "packages/registry/src/package-spec.js"]);
    git(cwd, ["commit", "-m", "update registry package spec"]);
    const headSha = git(cwd, ["rev-parse", "HEAD"]);

    git(cwd, ["switch", "main"]);
    const contentDir = path.join(cwd, "content", "mcp");
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, "already-merged.mdx"),
      "---\ntitle: Already Merged\n---\n",
    );
    git(cwd, ["add", "content/mcp/already-merged.mdx"]);
    git(cwd, ["commit", "-m", "add unrelated base content"]);

    const outputs = runClassifier(cwd, baseSha, {
      BASE_REF: "main",
      HEAD_SHA: headSha,
    });
    expect(outputs).toMatchObject({
      content: "false",
      registry: "true",
      web: "false",
      raycast: "false",
    });
    expect(JSON.parse(outputs.changed_files_json)).toEqual([
      { filename: "packages/registry/src/package-spec.js", status: "added" },
    ]);
  });

  it("threads a delete-only content PR as a removed entry (#content-deletion)", () => {
    const { cwd } = createFixtureRepo();

    const contentDir = path.join(cwd, "content", "agents");
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, "example.mdx"),
      "---\ntitle: Example\n---\n",
    );
    git(cwd, ["add", "content/agents/example.mdx"]);
    git(cwd, ["commit", "-m", "add content entry"]);
    const baseSha = git(cwd, ["rev-parse", "HEAD"]);

    git(cwd, ["rm", "content/agents/example.mdx"]);
    git(cwd, ["commit", "-m", "remove content entry"]);
    const history = "apps/web/src/lib/entry-history.json";
    fs.mkdirSync(path.dirname(path.join(cwd, history)), { recursive: true });
    const saveHistory = (retired: string[]) => {
      fs.writeFileSync(
        path.join(cwd, history),
        JSON.stringify({ redirects: {}, retired }),
      );
      git(cwd, ["add", history]);
      git(cwd, ["commit", "-m", "record removals"]);
    };
    saveHistory([]);
    expect(() => runClassifier(cwd, baseSha)).toThrow(
      /Record agents\/example once/,
    );
    saveHistory(["agents/example"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(JSON.parse(outputs.changed_files_json)).toEqual([
      { filename: history, status: "added" },
      { filename: "content/agents/example.mdx", status: "removed" },
    ]);
  });

  function commitFile(cwd: string, file: string, text = "Text.\n") {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), text);
    git(cwd, ["add", "--all"]);
    git(cwd, ["commit", "-m", `write ${path.basename(file)}`]);
  }

  it("checks packages for a file whose name git would quote", () => {
    const { cwd, baseSha } = createFixtureRepo();
    const file = "content/skills/example/references/é notes.md";
    commitFile(cwd, file);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs.packages).toBe("true");
    expect(JSON.parse(outputs.changed_files_json)).toEqual([
      { filename: file, status: "added" },
    ]);
  });

  it("checks packages when a file moves out of one", () => {
    const { cwd } = createFixtureRepo();
    commitFile(cwd, "content/skills/example/SKILL.md");
    const baseSha = git(cwd, ["rev-parse", "HEAD"]);
    fs.mkdirSync(path.join(cwd, "docs"));
    git(cwd, ["mv", "content/skills/example/SKILL.md", "docs/example.md"]);
    git(cwd, ["commit", "-m", "move the skill"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs.packages).toBe("true");
    expect(JSON.parse(outputs.changed_files_json)).toEqual([
      { filename: "content/skills/example/SKILL.md", status: "removed" },
      { filename: "docs/example.md", status: "added" },
    ]);
  });

  it("checks packages for a packaged skill's entry, not for other skills", () => {
    const { cwd } = createFixtureRepo();
    commitFile(cwd, "content/skills/packaged/SKILL.md");
    const baseSha = git(cwd, ["rev-parse", "HEAD"]);
    commitFile(cwd, "content/skills/linked.mdx");
    expect(runClassifier(cwd, baseSha).packages).toBe("false");
    fs.rmSync(path.join(cwd, "github-output.txt"));
    commitFile(cwd, "content/skills/packaged.mdx");
    expect(runClassifier(cwd, baseSha).packages).toBe("true");
  });

  it("checks skill installs when the code that makes a page's skill changes", () => {
    for (const file of [
      "packages/registry/src/presentation-lib.js",
      "packages/registry/src/content-schema-lib.js",
      "scripts/lib/agent-skills-index.mjs",
    ]) {
      const { cwd, baseSha } = createFixtureRepo();
      commitFile(cwd, file);
      expect(runClassifier(cwd, baseSha)).toMatchObject({
        content_config: "true",
        packages: "true",
      });
    }
  });

  it("scans the ZIP of the plugin when the plugin changes", () => {
    const { cwd, baseSha } = createFixtureRepo();
    commitFile(cwd, "integrations/plugin/README.md");
    expect(runClassifier(cwd, baseSha).packages).toBe("true");
  });

  it("checks the plugin list when it or its builder changes", () => {
    for (const file of [
      ".claude-plugin/marketplace.json",
      "content/skills/example/assets/template.csv",
      "integrations/plugin/skills/find-tools/SKILL.md",
      "scripts/lib/plugin-marketplace.mjs",
    ]) {
      const { cwd, baseSha } = createFixtureRepo();
      commitFile(cwd, file);
      expect(runClassifier(cwd, baseSha).registry).toBe("true");
    }
  });

  it("routes direct PR submission automation changes through full owned validation lanes", () => {
    const { cwd, baseSha } = createFixtureRepo();
    const scriptDir = path.join(cwd, "scripts");
    fs.mkdirSync(scriptDir, { recursive: true });
    fs.writeFileSync(
      path.join(scriptDir, "analyze-submission-risk.mjs"),
      "console.log('changed');\n",
    );
    git(cwd, ["add", "scripts/analyze-submission-risk.mjs"]);
    git(cwd, ["commit", "-m", "update submission automation"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs).toMatchObject({
      ci: "true",
      content: "false",
      registry: "true",
      web: "true",
    });
  });

  it("fails closed by routing otherwise unclassified scripts through CI validation", () => {
    const { cwd, baseSha } = createFixtureRepo();
    const scriptDir = path.join(cwd, "scripts");
    fs.mkdirSync(scriptDir, { recursive: true });
    fs.writeFileSync(
      path.join(scriptDir, "report-thin-content.mjs"),
      "console.log('changed');\n",
    );
    git(cwd, ["add", "scripts/report-thin-content.mjs"]);
    git(cwd, ["commit", "-m", "update unclassified script"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs).toMatchObject({
      ci: "true",
    });
  });

  it("fails closed by routing otherwise unclassified regression tests through CI validation", () => {
    const { cwd, baseSha } = createFixtureRepo();
    const testsDir = path.join(cwd, "tests");
    fs.mkdirSync(testsDir, { recursive: true });
    fs.writeFileSync(
      path.join(testsDir, "codeql-regressions.test.ts"),
      "import { expect, it } from 'vitest';\nit('changed', () => expect(true).toBe(true));\n",
    );
    git(cwd, ["add", "tests/codeql-regressions.test.ts"]);
    git(cwd, ["commit", "-m", "update unclassified test"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs).toMatchObject({
      ci: "true",
    });
  });

  it("routes a Wrangler config anywhere in the repo through the web lane, where the free-tier guard runs", () => {
    for (const config of [
      "apps/worker/wrangler.jsonc",
      "wrangler.toml",
      "packages/x/wrangler.preview.json",
    ]) {
      const { cwd, baseSha } = createFixtureRepo();
      fs.mkdirSync(path.join(cwd, path.dirname(config)), { recursive: true });
      fs.writeFileSync(path.join(cwd, config), "{}\n");
      git(cwd, ["add", config]);
      git(cwd, ["commit", "-m", "add a Wrangler config"]);

      expect(runClassifier(cwd, baseSha), config).toMatchObject({
        web: "true",
      });
    }
  });

  it("no longer classifies deleted submission-automation and issue-template script names as content or registry infra", () => {
    const { cwd, baseSha } = createFixtureRepo();
    const scriptDir = path.join(cwd, "scripts");
    fs.mkdirSync(scriptDir, { recursive: true });
    for (const name of [
      "generate-issue-templates.mjs",
      "import-submission-issue.mjs",
      "validate-submission-issue.mjs",
    ]) {
      fs.writeFileSync(path.join(scriptDir, name), "console.log('changed');\n");
      git(cwd, ["add", `scripts/${name}`]);
    }
    git(cwd, ["commit", "-m", "touch deleted script names"]);

    const outputs = runClassifier(cwd, baseSha);
    expect(outputs).toMatchObject({
      ci: "true",
      content: "false",
      content_config: "false",
      registry: "false",
    });
  });
});
