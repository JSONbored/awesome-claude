// Checks the MCP servers of every app.

import fs from "node:fs";
import path from "node:path";

import * as apps from "./apps.mjs";
import { entriesOf, isTable, listOf, textsIn } from "./context.mjs";
import { hasVariable, IS_PATH, keysOf, LOCAL_HOST, urlOf } from "./keys.mjs";
import { programName, shellWords, whatItRuns } from "./runs.mjs";

const addressOf = ({ url, serverUrl, httpUrl }) =>
  [url, serverUrl, httpUrl].find((one) => typeof one === "string" && one);
const wordsOf = ({ command, args }) => [
  ...textsIn([command].flat()),
  ...textsIn(args),
];
const keysIn = (server) => keysOf(server, wordsOf(server), addressOf(server));

export function checkServers(at, context) {
  const { attempt, load, report, reportKeys } = context;
  const isOff = offIn(at, context);
  const isSet = setVariables(at, context);
  const rows = [];
  for (const place of at.mcp) {
    const settings = attempt(place.file, () => {
      const whole = load(place.file, place.strict);
      return place.within ? place.within(whole) : whole;
    });
    if (!isTable(settings)) continue;
    if (apps.usesWrongList(settings, place.list)) {
      const detail = `it has to be called "${place.list}"`;
      report("servers-not-read", place.file, "the list of servers", detail);
    }
    for (const [name, server] of entriesOf(settings[place.list]))
      attempt(place.file, () => {
        if (!isTable(server)) return;
        const off = isOff(place, name, server);
        reportKeys(place, name, keysIn(server), { off });
        const one = { place, name, server, off, isSet };
        const row = checkServer(at, context, one);
        if (row) rows.push({ ...row, place, name, off, settings: server });
      });
  }
  for (const place of at.notRead)
    attempt(place.file, () => {
      const servers = entriesOf(load(place.file, true).mcpServers);
      if (!servers.length || at.mcp.some(({ file }) => file === place.file))
        return;
      const names = servers.map(([name]) => name).join(", ");
      const detail = "Claude Code reads .mcp.json and ~/.claude.json";
      report("servers-not-read", place.file, names, detail);
      for (const [name, server] of servers)
        if (isTable(server)) reportKeys(place, name, keysIn(server));
    });
  reportTwins(rows, context);
  return rows.map(({ place, name, runs, target, off }) => ({
    app: place.app,
    scope: place.scope,
    name,
    runs,
    target,
    off,
  }));
}

/** Tells which servers are turned off. */
function offIn(at, { attempt, load }) {
  const claude = attempt(at.claudeJson, () =>
    at.thisProject(load(at.claudeJson, true)),
  );
  const turnedOff = new Set(listOf(claude?.disabledMcpServers));
  const refused = new Set(
    [claude, ...at.claudeSettings.map(({ file }) => load(file, true))].flatMap(
      (settings) => listOf(settings?.disabledMcpjsonServers),
    ),
  );
  // Claude Code has lists of its own and ignores a `disabled` in the settings.
  return ({ app, scope }, name, server) =>
    app === "Claude Code"
      ? turnedOff.has(name) || (scope === "project" && refused.has(name))
      : server.disabled === true || server.enabled === false;
}

/** Tells whether Claude Code has a value for a variable. */
function setVariables(at, { env, load, windows }) {
  // Only its own shell shows which variables it has.
  if (!env.CLAUDECODE || env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB)
    return () => true;
  const own = (name) => (windows ? name.toUpperCase() : name);
  const names = new Set(
    [env, ...at.claudeSettings.map(({ file }) => load(file, true).env)]
      .flatMap((settings) => Object.keys(settings ?? {}))
      .map(own),
  );
  // It gives this one to the servers, but does not put it into the settings.
  names.delete("CLAUDE_PROJECT_DIR");
  return (name) => names.has(own(name));
}

function checkServer(at, context, { place, name, server, off, isSet }) {
  const { file, app } = place;
  const mistake = apps.mistakeIn(app, name, server);
  // Codex does not start at all when it cannot read one server.
  if (mistake && app === "Codex")
    context.report("unreadable-file", file, name, mistake);
  else if (mistake && !off)
    context.report("server-skipped", file, name, mistake);

  const report = (id, detail) =>
    !off && !mistake && context.report(id, file, name, detail);
  const ignored = apps.ignoredSetting(app, server);
  if (ignored) report("setting-ignored", ignored);
  for (const where of apps.wrongVariables(app, server))
    report("variable-form", where);
  for (const where of apps.hiddenSpaces(server)) report("hidden-space", where);
  if (app === "Claude Code")
    for (const variable of apps.variablesIn(server))
      if (!isSet(variable)) report("variable-not-set", variable);

  const address = addressOf(server);
  if (address && (server.type ? server.type !== "stdio" : !server.command)) {
    const host = urlOf(address)?.hostname ?? "";
    const open = /^http:/i.test(address) && !hasVariable(address);
    if (open && !LOCAL_HOST.test(host)) report("not-encrypted", host);
    return { runs: "web", target: host || "an address from a variable" };
  }
  return wordsOf(server).length
    ? checkProgram(at, context, { app, server, report })
    : undefined;
}

// These start a program as it stands there. Another app may replace a ~.
const EXACT = new Set(["Claude Code", "Codex"]);

function checkProgram(at, { atHome, find }, { app, server, report }) {
  const given = wordsOf(server);
  const [first] = given;
  const located = (file) => (EXACT.has(app) ? file : atHome(file));
  const folder = path.resolve(
    at.root,
    typeof server.cwd === "string" && !hasVariable(server.cwd)
      ? atHome(server.cwd)
      : "",
  );
  const isThere = (program) =>
    hasVariable(program) || find(located(program), folder);
  // Some write the whole command line into `command`.
  const words =
    /\s/.test(first) && !isThere(first)
      ? [...shellWords(first), ...given.slice(1)]
      : given;
  const runs = whatItRuns(words);

  // What the app has to find, and what that starts in turn.
  const missing = [...(EXACT.has(app) ? [first] : []), runs.command].find(
    (program) => program && !isThere(program),
  );
  const script = runs.file ?? "";
  // Codex starts a server in a folder of its own.
  const placed = !/^\./.test(script) || app !== "Codex" || server.cwd;
  if (missing) report("program-missing", whyMissing(missing));
  else if (
    IS_PATH.test(script) &&
    placed &&
    !hasVariable(script) &&
    !fs.existsSync(path.resolve(folder, located(script)))
  )
    report("file-missing", whyMissing(script));

  // Without a version, npx takes the one that the project has installed.
  const installed =
    runs.kind === "npm" &&
    words.includes(runs.name) &&
    fs.existsSync(path.join(at.root, "node_modules", runs.name));
  if (runs.fixed === false && !installed) report("no-fixed-version", runs.name);
  return { runs: runs.kind, target: runs.name ?? "a command line" };
}

/** What to say about a program or a file that is not there. */
function whyMissing(command) {
  if (/^~/.test(command)) return "the app does not replace the ~";
  if (/^\w+=/.test(command)) return 'a variable has to stand in "env"';
  if (/\s/.test(command) && !IS_PATH.test(command))
    return 'what follows the program has to stand in "args"';
  const name = programName(command);
  return /^[\w.+-]+$/.test(name) ? name : undefined;
}

/** One server under two names. Two accounts of one service are two servers. */
function reportTwins(rows, { report }) {
  const sorted = (value) =>
    isTable(value)
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, item]) => [key, sorted(item)]),
        )
      : value;
  const groups = new Map();
  for (const row of rows.filter(({ off }) => !off)) {
    const key = JSON.stringify([row.place.app, sorted(row.settings)]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) {
    const names = [...new Set(group.map(({ name }) => name))];
    if (names.length > 1)
      report("same-server-twice", group[1].place.file, names.join(", "));
  }
}
