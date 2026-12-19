import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseDocument } from "yaml";

import { repoRoot } from "./helpers/registry-fixtures";

// CI runs contributors' pull requests, so what it downloads and what a step's
// shell sees must not be steerable from outside the repository. Each rule here
// was a finding: Trunk was installed by piping get.trunk.io into bash (and the
// Flaky Tests uploader came from whatever release was latest, unverified),
// checkouts left the job token in .git/config, and `${{ }}` values were pasted
// into shell scripts. Reach: every workflow and every local composite action.

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
};
type Source = { file: string; steps: Step[] };

function read(relative: string) {
  return fs.readFileSync(path.join(repoRoot, relative), "utf8");
}

function parse(relative: string) {
  const doc = parseDocument(read(relative), { uniqueKeys: true });
  expect(doc.errors.map(String), `${relative} parses with unique keys`).toEqual(
    [],
  );
  return doc.toJS() as {
    jobs?: Record<string, { steps?: Step[] }>;
    runs?: { steps?: Step[] };
  };
}

function ciFiles() {
  const workflows = fs
    .readdirSync(path.join(repoRoot, ".github/workflows"))
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => `.github/workflows/${name}`);
  const actionsDir = path.join(repoRoot, ".github/actions");
  const actions = fs.existsSync(actionsDir)
    ? fs
        .readdirSync(actionsDir)
        .map((name) => `.github/actions/${name}/action.yml`)
        .filter((file) => fs.existsSync(path.join(repoRoot, file)))
    : [];
  return [...workflows, ...actions];
}

function sources(): Source[] {
  return ciFiles().map((file) => {
    const doc = parse(file);
    const steps = [
      ...Object.values(doc.jobs ?? {}).flatMap((job) => job.steps ?? []),
      ...(doc.runs?.steps ?? []),
    ];
    return { file, steps };
  });
}

/** Text after the last `#` that is not inside quotes is a comment; good enough for one-line commands. */
function commandLines(run: string) {
  return run
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !/^echo\b/.test(line));
}

export function pipesDownloadToShell(run: string) {
  return commandLines(run).some((line) =>
    /\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/.test(line),
  );
}

export function isPinnedUses(uses: string) {
  if (uses.startsWith("./")) return true;
  if (uses.startsWith("docker://")) return /@sha256:[0-9a-f]{64}$/.test(uses);
  return /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(uses);
}

describe("CI supply chain", () => {
  const all = sources();

  it("reads every workflow and the local composite actions", () => {
    const files = all.map((source) => source.file);
    expect(files).toContain(".github/workflows/content-validation.yml");
    expect(files).toContain(".github/actions/setup-trunk/action.yml");
    expect(all.flatMap((source) => source.steps).length).toBeGreaterThan(100);
  });

  it("never pipes a download into a shell", () => {
    const offenders = all.flatMap(({ file, steps }) =>
      steps
        .filter((step) => step.run && pipesDownloadToShell(step.run))
        .map((step) => `${file}: ${step.name ?? step.run}`),
    );
    expect(offenders).toEqual([]);
  });

  it("pins every action to a full commit SHA", () => {
    const offenders = all.flatMap(({ file, steps }) =>
      steps
        .filter((step) => step.uses && !isPinnedUses(step.uses))
        .map((step) => `${file}: ${step.uses}`),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the job token out of .git/config on every checkout", () => {
    const offenders = all.flatMap(({ file, steps }) =>
      steps
        .filter(
          (step) =>
            step.uses?.startsWith("actions/checkout@") &&
            step.with?.["persist-credentials"] !== false,
        )
        .map((step) => `${file}: ${step.name ?? step.uses}`),
    );
    expect(offenders).toEqual([]);
  });

  it("passes expressions to shell scripts through env, never inline", () => {
    const offenders = all.flatMap(({ file, steps }) =>
      steps
        .filter((step) => step.run && /\$\{\{/.test(step.run))
        .map((step) => `${file}: ${step.name ?? step.run?.slice(0, 60)}`),
    );
    expect(offenders).toEqual([]);
  });

  it("runs Trunk only from the pinned setup action", () => {
    const usesTrunk = all.filter(({ steps }) =>
      steps.some((step) =>
        /(^|\s)(trunk|trunk-analytics-cli)\s/m.test(step.run ?? ""),
      ),
    );
    expect(usesTrunk.length).toBeGreaterThan(0);
    for (const { file, steps } of usesTrunk) {
      if (file.startsWith(".github/actions/")) continue;
      expect(
        steps.some((step) => step.uses === "./.github/actions/setup-trunk"),
        `${file} runs trunk without ./.github/actions/setup-trunk`,
      ).toBe(true);
    }
  });

  it("pins the Trunk CLI's digest beside its version", () => {
    const cli = (
      parse(".trunk/trunk.yaml") as {
        cli?: { version?: string; sha256?: Record<string, string> };
      }
    ).cli;
    expect(cli?.version).toMatch(/^\d+\.\d+\.\d+$/);
    for (const platform of ["linux_x86_64", "darwin_arm64"]) {
      expect(cli?.sha256?.[platform], `cli.sha256.${platform}`).toMatch(
        /^[0-9a-f]{64}$/,
      );
    }
    const action = read(".github/actions/setup-trunk/action.yml");
    expect(action).toMatch(/FLAKY_TESTS_VERSION: \d+\.\d+\.\d+\n/);
    expect(action).toMatch(/FLAKY_TESTS_SHA256: [0-9a-f]{64}\n/);
    expect(action).toContain("sha256sum -c -");
  });
});

describe("site database migrations", () => {
  const file = ".github/workflows/site-db-migrations.yml";
  const doc = parseDocument(read(file)).toJS() as {
    on: Record<string, unknown>;
    jobs: Record<string, { if?: string; steps: (Step & { if?: string })[] }>;
  };

  it("runs only when a maintainer dispatches it from main", () => {
    expect(Object.keys(doc.on)).toEqual(["workflow_dispatch"]);
    for (const job of Object.values(doc.jobs))
      expect(job.if).toBe("github.ref == 'refs/heads/main'");
  });

  it("applies only the pending migrations the run names", () => {
    const steps = Object.values(doc.jobs).flatMap((job) => job.steps);
    const applying = steps.filter((step) =>
      /migrations apply/.test(step.run ?? ""),
    );
    expect(applying).toHaveLength(1);
    expect(applying[0].if).toBe("${{ inputs.apply != '' }}");
    const run = applying[0].run ?? "";
    expect(run).toContain('"$pending" != "$wanted"');
    expect(run.indexOf("exit 1")).toBeLessThan(run.indexOf("migrations apply"));
    expect(run).not.toContain("--force");
  });
});

describe("CI supply chain rules refuse what they guard", () => {
  it("catches the installer pipe it replaced, and its variants", () => {
    expect(
      pipesDownloadToShell("curl https://get.trunk.io -fsSL | bash -s -- -y"),
    ).toBe(true);
    expect(
      pipesDownloadToShell("wget -qO- https://x.example/i.sh | sudo sh"),
    ).toBe(true);
    expect(pipesDownloadToShell('curl -fsSL "$url" -o tool.tar.gz')).toBe(
      false,
    );
    expect(pipesDownloadToShell("echo 'curl https://x | bash'")).toBe(false);
  });

  it("tells a SHA pin from a tag or branch", () => {
    expect(
      isPinnedUses("actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd"),
    ).toBe(true);
    expect(isPinnedUses("actions/checkout@v6")).toBe(false);
    expect(isPinnedUses("owner/repo/sub@main")).toBe(false);
    expect(isPinnedUses("./.github/actions/setup-trunk")).toBe(true);
    expect(isPinnedUses("docker://alpine:3")).toBe(false);
  });
});
