/**
 * `heyclaude-mcp install`: fetch an entry's install plan and carry it out.
 * The decisions are in install-lib.js; this file reads, prints and writes.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  applyStep,
  installHelpText,
  installPlanUrl,
  isInstallPlan,
  parseInstallArgs,
  renderInstallReport,
  resolveStepTarget,
} from "./install-lib.js";
import { packageName, packageVersion } from "./package-metadata.js";

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PLAN_BYTES = 2_000_000;

async function fetchPlan(url, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: {
      accept: "application/json",
      "user-agent": `${packageName}/${packageVersion}`,
    },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) throw new Error("No such entry.");
  if (!response.ok) throw new Error(`The site answered ${response.status}.`);
  const body = await response.text();
  if (body.length > MAX_PLAN_BYTES) throw new Error("The plan is too large.");
  let plan;
  try {
    plan = JSON.parse(body);
  } catch {
    throw new Error("The site did not answer with JSON.");
  }
  if (!isInstallPlan(plan))
    throw new Error(
      `The site answered with a plan this version does not understand. Update ${packageName}.`,
    );
  return plan;
}

async function readIfPresent(file) {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Runs the command. Returns the process exit code: 0 when every entry was
 * planned or written, 1 when any step could not be.
 */
export async function runInstall(argv, context = {}) {
  const {
    env = process.env,
    cwd = process.cwd(),
    home = os.homedir(),
    fetchImpl = fetch,
    print = (line) => console.log(line),
  } = context;
  const options = parseInstallArgs(argv, env);
  if (options.help) {
    print(installHelpText);
    return 0;
  }
  const scope = {
    global: options.global,
    home,
    dir: path.resolve(cwd, options.dir || "."),
  };
  const report = [];
  let failed = false;

  for (const entryKey of options.entries) {
    let plan;
    try {
      plan = await fetchPlan(
        installPlanUrl(options.siteUrl, entryKey, options.client),
        fetchImpl,
      );
    } catch (error) {
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      report.push({ entry: entryKey, error: message });
      if (!options.json) print(`${entryKey}\n  ${message}`);
      continue;
    }
    const results = [];
    for (const step of plan.supported ? plan.steps : []) {
      const resolved = resolveStepTarget(step, scope);
      if (resolved.error) {
        results.push({ status: "conflict", message: resolved.error });
        continue;
      }
      const outcome = applyStep(step, await readIfPresent(resolved.target), {
        force: options.force,
      });
      results.push({ ...outcome, ...resolved });
    }
    if (
      !plan.supported ||
      results.some((result) => result.status === "conflict")
    )
      failed = true;
    // Write an entry only when every one of its steps can be written, so a
    // conflict never leaves it half installed.
    const writable =
      options.write && !results.some((result) => result.status === "conflict");
    if (writable) {
      for (const result of results) {
        if (result.status !== "create" && result.status !== "update") continue;
        await fs.mkdir(path.dirname(result.target), { recursive: true });
        await fs.writeFile(result.target, result.content);
      }
    }
    report.push({
      entry: plan.entry,
      client: plan.client,
      supported: plan.supported,
      ...(plan.supported ? {} : { reason: plan.reason }),
      written: writable,
      steps: results.map(({ status, target, message }) => ({
        status,
        ...(target ? { file: target } : {}),
        ...(message ? { message } : {}),
      })),
    });
    if (!options.json)
      print(
        renderInstallReport(plan, results, {
          write: writable,
          showContent: !options.write,
        }),
      );
  }

  if (options.json) print(JSON.stringify({ entries: report }, null, 2));
  else if (!options.write && !failed)
    print("\nNothing was written. Run again with --write to install.");
  return failed ? 1 : 0;
}
