/**
 * `heyclaude-mcp install`, `list` and `update`: fetch an entry's install plan
 * and carry it out, and keep a record of what was installed. The decisions are
 * in install-lib.js and install-record-lib.js; this file reads, prints and
 * writes.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";

import {
  applyStep,
  installHelpText,
  installPlanUrl,
  isInstallPlan,
  listHelpText,
  parseInstallArgs,
  planRunsCode,
  renderInstallReport,
  resolveStepTarget,
  updateHelpText,
} from "./install-lib.js";
import {
  INSTALL_RECORD_PATH,
  installedBlock,
  nothingNew,
  parseInstallRecord,
  recordInstall,
  recordedFileState,
  removedSince,
  renderInstallList,
  resolveRecordedFile,
  selectInstalls,
  serializeInstallRecord,
  unchangedSinceInstall,
} from "./install-record-lib.js";
import { packageName, packageVersion } from "./package-metadata.js";
import { requiredSecretsFromSteps } from "./registry-install-plan-lib.js";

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

/** Asks a yes/no question on the terminal. Anything but y or yes is no. */
async function askOnTerminal(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
  const terminal = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await terminal.question(`${question} [y/N] `);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    terminal.close();
  }
}

function runContext(context) {
  return {
    env: process.env,
    cwd: process.cwd(),
    home: os.homedir(),
    fetchImpl: fetch,
    print: (line) => console.log(line),
    confirm: askOnTerminal,
    now: () => new Date().toISOString(),
    ...context,
  };
}

function scopeOf(options, { cwd, home }) {
  return {
    global: options.global,
    home,
    dir: path.resolve(cwd, options.dir || "."),
  };
}

const recordFile = (scope) =>
  path.join(scope.global ? scope.home : scope.dir, INSTALL_RECORD_PATH);

/** Fetches a plan, or returns the reason it could not be fetched. */
async function planOrError(options, entryKey, client, fetchImpl) {
  try {
    const url = installPlanUrl(options.siteUrl, entryKey, client);
    const plan = await fetchPlan(url, fetchImpl);
    if (plan.entry !== entryKey)
      throw new Error("The site answered with the plan of another entry.");
    return { plan };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Carries out one plan: decides every step, asks before a script is written,
 * writes when asked to, and prints what happened. `install` is the entry's
 * record from an earlier install, if any: a file nobody changed since may be
 * replaced by a newer version without --force. An `update` changes only what
 * is new on the site.
 */
async function carryOut(
  plan,
  { options, scope, print, confirm, install, update = false },
) {
  const results = [];
  for (const step of plan.supported ? plan.steps : []) {
    const resolved = resolveStepTarget(step, scope);
    if (resolved.error) {
      results.push({ status: "conflict", message: resolved.error });
      continue;
    }
    const existing = await readIfPresent(resolved.target);
    const { relative } = resolved;
    if (update && !options.force) {
      const status = removedSince(install, step, relative, existing)
        ? "removed"
        : nothingNew(install, step, relative) && "unchanged";
      if (status) {
        results.push({ status, ...resolved });
        continue;
      }
    }
    const outcome = applyStep(step, existing, {
      force:
        options.force ||
        unchangedSinceInstall(install, step, relative, existing),
      installed: installedBlock(install, step, relative, existing),
      update,
    });
    results.push({ ...outcome, ...resolved });
  }
  // Write an entry only when every one of its steps can be written, so a
  // conflict never leaves it half installed.
  const conflicted = results.some((result) => result.status === "conflict");
  const pending = results.some(
    (result) => result.status === "create" || result.status === "update",
  );
  // A hook or statusline is a script the coding agent runs on its own, so it
  // is shown and confirmed before it is written, unless --allow-scripts.
  let declined = false;
  if (options.write && !conflicted && pending && planRunsCode(plan)) {
    if (!options.allowScripts) {
      if (!options.json)
        print(
          renderInstallReport(plan, results, {
            write: false,
            showContent: true,
          }),
        );
      declined = !(await confirm(
        `${plan.entry} installs a script ${plan.client} runs on its own. Install it?`,
      ));
    }
  }
  const writable = options.write && !conflicted && !declined;
  if (writable) {
    for (const [index, result] of results.entries()) {
      if (result.status !== "create" && result.status !== "update") continue;
      await fs.mkdir(path.dirname(result.target), { recursive: true });
      await fs.writeFile(result.target, result.content);
      if (plan.steps[index]?.executable === true)
        await fs.chmod(result.target, 0o755);
    }
  }
  if (!options.json) {
    if (declined)
      print(
        `  Not installed. Run again with --allow-scripts to install ${plan.entry} without being asked.`,
      );
    else
      print(
        renderInstallReport(plan, results, {
          write: writable,
          showContent: !options.write,
          needed: requiredSecretsFromSteps(plan.steps).map(({ name }) => name),
        }),
      );
  }
  return {
    failed: !plan.supported || conflicted || declined,
    pending: pending && !conflicted,
    // An entry is recorded once all of its files are in place.
    installed: writable && plan.supported && results.length > 0,
    results,
    item: {
      entry: plan.entry,
      client: plan.client,
      supported: plan.supported,
      ...(plan.supported ? {} : { reason: plan.reason }),
      written: writable,
      ...(declined ? { declined: true } : {}),
      steps: results.map(({ status, target, message }) => ({
        status,
        ...(target ? { file: target } : {}),
        ...(message ? { message } : {}),
      })),
    },
  };
}

/** Reads the record of installs, or the reason it cannot be used. */
async function readRecord(scope) {
  try {
    return {
      record: parseInstallRecord(await readIfPresent(recordFile(scope))),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

async function writeRecord(scope, record) {
  const file = recordFile(scope);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, serializeInstallRecord(record));
}

/**
 * Runs `install`. Returns the process exit code: 0 when every entry was
 * planned or written, 1 when any step could not be.
 */
export async function runInstall(argv, context = {}) {
  const { env, cwd, home, fetchImpl, print, confirm, now } =
    runContext(context);
  const options = parseInstallArgs(argv, env);
  if (options.help) {
    print(installHelpText);
    return 0;
  }
  const scope = scopeOf(options, { cwd, home });
  const report = [];
  let failed = false;
  // A record that cannot be read is left as it is: the install goes ahead,
  // unrecorded.
  const stored = await readRecord(scope);
  let record = stored.record;
  let recorded = false;

  for (const entryKey of options.entries) {
    const { plan, error } = await planOrError(
      options,
      entryKey,
      options.client,
      fetchImpl,
    );
    if (!plan) {
      failed = true;
      report.push({ entry: entryKey, error });
      if (!options.json) print(`${entryKey}\n  ${error}`);
      continue;
    }
    const install = record?.installs.find(
      (item) => item.entry === plan.entry && item.client === plan.client,
    );
    const outcome = await carryOut(plan, {
      options,
      scope,
      print,
      confirm,
      install,
    });
    if (outcome.failed) failed = true;
    if (outcome.installed && record) {
      record = recordInstall(record, plan, outcome.results, now());
      recorded = true;
    }
    report.push(outcome.item);
  }

  if (recorded) await writeRecord(scope, record);
  if (options.json) print(JSON.stringify({ entries: report }, null, 2));
  else {
    if (stored.error && options.write)
      print(`\nNot recorded for list and update: ${stored.error}`);
    if (!options.write && !failed)
      print("\nNothing was written. Run again with --write to install.");
  }
  return failed ? 1 : 0;
}

/**
 * Runs `list`: prints the recorded installs and the state of their files.
 * Returns 0, or 1 when the record cannot be read.
 */
export async function runList(argv, context = {}) {
  const { env, cwd, home, print } = runContext(context);
  const options = parseInstallArgs(argv, env, "list");
  if (options.help) {
    print(listHelpText);
    return 0;
  }
  const scope = scopeOf(options, { cwd, home });
  const { record, error } = await readRecord(scope);
  if (!record) {
    print(options.json ? JSON.stringify({ error }, null, 2) : error);
    return 1;
  }
  const rows = [];
  for (const install of record.installs) {
    const files = [];
    for (const file of install.files) {
      const resolved = resolveRecordedFile(file, scope);
      files.push({
        path: file.path,
        state: resolved.error
          ? "refused"
          : recordedFileState(file, await readIfPresent(resolved.target)),
      });
    }
    rows.push({ install, files });
  }
  if (options.json)
    print(
      JSON.stringify(
        {
          installs: rows.map(({ install, files }) => ({
            entry: install.entry,
            client: install.client,
            title: install.title,
            installedAt: install.installedAt,
            updatedAt: install.updatedAt,
            files,
          })),
        },
        null,
        2,
      ),
    );
  else print(renderInstallList(rows, { global: options.global }));
  return 0;
}

/**
 * Runs `update`: checks recorded installs against the site and, with --write,
 * brings them up to date. Returns 0 when every entry is current or was
 * updated, 1 when any could not be.
 */
export async function runUpdate(argv, context = {}) {
  const { env, cwd, home, fetchImpl, print, confirm, now } =
    runContext(context);
  const options = parseInstallArgs(argv, env, "update");
  if (options.help) {
    print(updateHelpText);
    return 0;
  }
  const scope = scopeOf(options, { cwd, home });
  const stored = await readRecord(scope);
  if (!stored.record) {
    print(
      options.json
        ? JSON.stringify({ error: stored.error }, null, 2)
        : stored.error,
    );
    return 1;
  }
  let record = stored.record;
  const { installs, unknown } = selectInstalls(record, options.entries);
  const report = [];
  let failed = false;
  let pending = false;
  let recorded = false;

  for (const entryKey of unknown) {
    failed = true;
    const error = "Not recorded as installed here.";
    report.push({ entry: entryKey, error });
    if (!options.json) print(`${entryKey}\n  ${error}`);
  }
  for (const install of installs) {
    const { plan, error } = await planOrError(
      options,
      install.entry,
      install.client,
      fetchImpl,
    );
    if (!plan) {
      failed = true;
      report.push({ entry: install.entry, client: install.client, error });
      if (!options.json) print(`${install.entry}\n  ${error}`);
      continue;
    }
    const outcome = await carryOut(plan, {
      options,
      scope,
      print,
      confirm,
      install,
      update: true,
    });
    if (outcome.failed) failed = true;
    if (outcome.pending) pending = true;
    if (outcome.installed) {
      record = recordInstall(record, plan, outcome.results, now());
      recorded = true;
    }
    report.push(outcome.item);
  }

  if (recorded) await writeRecord(scope, record);
  if (options.json) print(JSON.stringify({ entries: report }, null, 2));
  else if (!installs.length && !unknown.length)
    print(renderInstallList([], { global: options.global }));
  else if (!options.write && pending)
    print("\nNothing was written. Run again with --write to update.");
  else if (!failed && !pending) print("\nEverything is up to date.");
  return failed ? 1 : 0;
}
