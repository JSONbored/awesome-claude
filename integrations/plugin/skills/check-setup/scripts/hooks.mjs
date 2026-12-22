// Checks the hooks, and the keys in the settings files that hold them.

import fs from "node:fs";
import path from "node:path";

import { entriesOf, listOf, textsIn } from "./context.mjs";
import { hasVariable, IS_PATH, judge, keysInWords } from "./keys.mjs";
import { isPlainCommand, programName, shellWords, unwrap } from "./runs.mjs";

const PROJECT_FOLDER = /\$\{CLAUDE_PROJECT_DIR\}|\$CLAUDE_PROJECT_DIR\b/g;
const GIT_FOLDER = /\$\(git rev-parse --show-toplevel\)/g;
const INTERPRETER =
  /^(?:python[\d.]*|node|bun|deno|ruby|perl|php|pwsh|powershell|(?:ba|z|da)?sh)$/;
const SCRIPT = /\.(?:sh|bash|zsh|py|rb|pl|php|ps1|[cm]?[jt]s)$/;

/** The script that a hook runs: its first word, or the first after `python3`. */
function scriptOf(words) {
  const [first = "", ...rest] = unwrap(words);
  const file = INTERPRETER.test(programName(first))
    ? rest.find((word) => !word.startsWith("-"))
    : first;
  return file && IS_PATH.test(file) && SCRIPT.test(file) ? file : undefined;
}

export function checkHooks(at, context) {
  const { atHome, attempt, load, report, reportKeys, show, windows } = context;
  const rows = [];
  for (const place of at.hooks) {
    const settings = load(place.file, place.strict);
    const inEnv = entriesOf(settings.env).map(([name, value]) => ({
      where: name,
      verdict: judge(name, value),
      value,
    }));
    reportKeys(
      place,
      "env",
      inEnv.filter(({ verdict }) => verdict),
    );
    for (const [event, groups] of entriesOf(settings.hooks))
      for (const hook of listOf(groups).flatMap((one) => listOf(one?.hooks)))
        attempt(place.file, () => {
          const given = typeof hook?.command === "string" ? hook.command : "";
          const command = given.replace(
            GIT_FOLDER,
            () => "$CLAUDE_PROJECT_DIR",
          );
          const words = [...shellWords(command), ...textsIn(hook?.args)].map(
            (word) =>
              word.replace(PROJECT_FOLDER, () => at.root.replaceAll("\\", "/")),
          );
          reportKeys(place, `hook ${event}`, keysInWords(words));

          const script = scriptOf(words);
          const file = script && path.resolve(at.root, atHome(script));
          // A line with a test or a `cd` knows better where its file is. On
          // Windows, a backslash can be a part of the path or an escape.
          if (
            file &&
            isPlainCommand(command) &&
            !(windows && command.includes("\\")) &&
            !hasVariable(file) &&
            !fs.existsSync(file)
          )
            report("hook-file-missing", place.file, event, {
              detail: show(file),
            });
          rows.push({
            app: place.app,
            file: show(place.file),
            event,
            runs: file ? show(file) : String(hook?.type ?? "command"),
          });
        });
  }
  return rows;
}
