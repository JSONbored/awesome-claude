// Checks the MCP servers in an app's settings. It has its rules from the plugin's own check, where
// they were tried out with the apps. It reads the text, runs nothing and sends nothing.

import {
  hiddenSpaces,
  ignoredSetting,
  mistakeIn,
  wrongVariables,
} from "../../../../integrations/plugin/skills/check-setup/scripts/apps.mjs";
import {
  hasVariable,
  keysOf,
  LOCAL_HOST,
  urlOf,
} from "../../../../integrations/plugin/skills/check-setup/scripts/keys.mjs";
import {
  programName,
  shellWords,
  whatItRuns,
} from "../../../../integrations/plugin/skills/check-setup/scripts/runs.mjs";
import {
  entriesOf,
  isTable,
} from "../../../../integrations/plugin/skills/check-setup/scripts/values.mjs";
import { clean, mayHoldKey, namesFor, toToml, wordsOf } from "@/lib/config-copy-lib";
import {
  readConfig,
  type ConfigApp,
  type ConfigFile,
  type ServerList,
} from "@/lib/config-file-lib";

type Table = Record<string, unknown>;

export type ServerReport = {
  name: string;
  /** The project that Claude Code keeps it for. */
  folder?: string;
  runs: "here" | "near" | "elsewhere" | "nowhere";
  /** The words of its command, or its address, without keys. */
  words: string[];
  url: string;
  /** What keeps the app from using it, and what to think about. */
  mistakes: string[];
  hints: string[];
};

export type ConfigReport = {
  app: ConfigApp;
  /** Why there is nothing to check. */
  problem?: string;
  /** Mistakes of the whole file. */
  mistakes: string[];
  servers: ServerReport[];
  /** The servers without their keys, and how many of these there were. */
  copy: string;
  hidden: number;
};

/** An app's name inside a sentence. */
const inText = (app: ConfigApp) => (app === "Claude app" ? "the Claude app" : app);
const atStart = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How an app wants a variable in its settings, or undefined where it replaces none. */
export function variableForm(app: ConfigApp, list: string): ((name: string) => string) | undefined {
  if (app === "Claude app" || app === "Codex" || app === "Zed") return undefined;
  if (app === "Claude Code" || app === "Gemini CLI" || (app === "VS Code" && list === "mcpServers"))
    return (name) => `\${${name}}`;
  return (name) => `\${env:${name}}`;
}
const toFillIn = (name: string) => `<${name}>`;

const addressOf = (server: Table) =>
  [server.url, server.serverUrl, server.httpUrl].find(
    (one): one is string => typeof one === "string" && Boolean(one.trim()),
  );

/** The name of a setting, "header X" or "argument 3", as the subject of a sentence. */
const subject = (where: string) =>
  where
    .replace(/^header /, "The header ")
    .replace(/^argument (\d)/, "Argument $1")
    .replace(/^argument /, "The argument ")
    .replace(/^the /, "The ");

/** What a guide writes for something of the reader, such as `/path/to/project`. */
const OF_A_GUIDE =
  /<[a-z][\w -]*>|(?:^|[/\\])path[/\\]to[/\\]|path_to_|[/\\](?:your[-_]?name|username)[/\\]/i;
const RUNNER =
  /^(?:npx|uvx|bunx|pnpx|npm|pnpm|yarn|bun|deno|node|python\d?|uv|pipx|docker|podman)$/;

/** An extension brings the command of its server along, and only has settings here. */
const isExtension = (app: ConfigApp, server: Table) =>
  (app === "Zed" || app === "Gemini CLI") && Object.keys(server).length > 0;

/** Why the app does not start a server, apart from what `mistakeIn` knows. */
function mistakesIn(app: ConfigApp, server: Table, address: string | undefined): string[] {
  const mistakes: string[] = [];
  const command = typeof server.command === "string" ? server.command.trim() : "";
  if (server.command === undefined && !address && !isExtension(app, server))
    mistakes.push("There is neither a command nor an address.");
  if (Array.isArray(server.command) && app !== "Codex")
    mistakes.push("The command has to be one text in quotes. What follows it goes into args.");
  if (server.args !== undefined && !Array.isArray(server.args))
    mistakes.push("args has to be a list in [ ].");
  for (const name of ["env", "headers"])
    if (server[name] !== undefined && !isTable(server[name]))
      mistakes.push(`${name} has to be a block in { }.`);
  const [program = "", ...rest] = command.split(/\s+/);
  if (/^\w+=/.test(program))
    mistakes.push(`${program.split("=")[0]} is a variable. It belongs in env, not in the command.`);
  // Guides for Cursor have the whole line here.
  else if (rest.length && RUNNER.test(programName(program)) && app !== "Cursor")
    mistakes.push(`Only "${program}" goes into the command. The rest belongs in args.`);
  else if (/^~/.test(program) && (app === "Claude Code" || app === "Codex"))
    mistakes.push(`${app} does not replace the ~. Write the whole path.`);
  if (address && !urlOf(address) && !hasVariable(address) && !/[<>]|^[A-Z][A-Z\d_]+$/.test(address))
    mistakes.push("The address is not complete. It begins with https://.");
  return mistakes;
}

/** What a package without a fixed version means, and what to write. */
function versionHint(words: string[]) {
  const { command = "", kind, name, fixed } = whatItRuns(words);
  if (fixed !== false || !name) return undefined;
  const program = programName(command);
  const first = `${name} has no fixed version, so ${program} can start one that you have not looked at.`;
  if (kind === "npm") return `${first} Name one, as in ${name}@x.y.z.`;
  if (kind === "pypi") {
    const mark = program === "uvx" && !words.includes("--from") ? "@" : "==";
    return `${first} Name one, as in ${name}${mark}x.y.z.`;
  }
  if (kind === "image") return `${first} Name a tag with a version, or the digest of the image.`;
  return `${program} takes what is at ${name} at that time, and that can change.${/^git(?:hub|lab)\./.test(name) ? " Name a commit behind it." : ""}`;
}

function checkServer(
  { app, isChosen }: ConfigFile,
  list: string,
  name: string,
  server: unknown,
): Pick<ServerReport, "runs" | "mistakes" | "hints"> {
  if (!isTable(server))
    return { runs: "nowhere", mistakes: ["This has to be a block in { }."], hints: [] };
  const address = addressOf(server);
  const words = wordsOf(server);
  const mistake = mistakeIn(app, name, server);
  const type = `"type": "${/\/sse\/?$/.test(address ?? "") ? "sse" : "http"}"`;
  const mistakes = mistakesIn(app, server, address);
  if (mistake && !mistakes.length)
    mistakes.push(
      `${atStart(inText(app))} ${app === "Codex" ? "does not start with this file" : "leaves this server out"}: ${mistake}.${
        mistake === 'there is no "type"' ? ` Add ${type}.` : ""
      }`,
    );

  const hints: string[] = [];
  if (!isChosen && app === "Cursor" && server.url && server.type === undefined)
    hints.push(`Claude Code would leave this server out. It also needs ${type}.`);
  const ignored = ignoredSetting(app, server);
  if (ignored) hints.push(`${atStart(inText(app))} ignores a setting here: ${ignored}.`);
  const form = variableForm(app, list);
  // The file of a project has another form than the older one of VS Code.
  for (const where of form?.("X") === "${X}" && app === "VS Code"
    ? []
    : wrongVariables(app, server))
    hints.push(
      `${subject(where)} has a variable in a form that ${inText(app)} does not replace. ${
        form
          ? `It has to be ${form("NAME")}.`
          : app === "Codex"
            ? "It takes the names of variables in env_vars, or in bearer_token_env_var."
            : "It replaces none."
      }`,
    );
  for (const where of hiddenSpaces(server))
    hints.push(`${subject(where)} begins or ends with a space or a line break.`);
  const seen = new Set<string>();
  for (const { where, verdict } of keysOf(server, words, address)) {
    if (verdict === "hide" || seen.has(where)) continue;
    seen.add(where);
    hints.push(
      verdict === "key"
        ? `${subject(where)} holds a key in plain text.`
        : verdict === "maybe"
          ? `${subject(where)} has a random part, which can be a key.`
          : `${subject(where)} still has the placeholder of an example.`,
    );
  }

  for (const [where, text] of [
    ...words.map((word, i) => [i ? `Argument ${i}` : "The command", word]),
    ...entriesOf(server.env).map(([key, value]) => [key, String(value)]),
  ])
    if (OF_A_GUIDE.test(text) && !hints.some((hint) => hint.startsWith(where)))
      hints.push(`${where} still has the placeholder of an example.`);

  const host = urlOf(address ?? "")?.hostname ?? "";
  const isNear = Boolean(host) && LOCAL_HOST.test(host);
  if (address) {
    if (/^(?:http|ws):/i.test(address) && !isNear && !hasVariable(address))
      hints.push("The address has no https, so others on the way can read what you send.");
    return { runs: isNear ? "near" : "elsewhere", mistakes, hints };
  }
  // Some write the whole line into the command.
  const [first = "", ...others] = words;
  const line = /\s/.test(first) ? [...shellWords(first), ...others] : words;
  const version = versionHint(line);
  if (version) hints.push(version);
  const { kind, name: program = "" } = whatItRuns(line);
  if (kind === "program" && /^(?:(?:ba|z|da|fi)?sh|cmd|powershell|pwsh)$/.test(program))
    hints.push("This runs a line in a shell. Read it first, because it can do all that you can.");
  const runs = words.length || isExtension(app, server) ? "here" : "nowhere";
  return { runs, mistakes, hints };
}

const VARIABLE = /\$\{(?:env:)?(\w+)/g;

/** The servers of a file without their keys. Empty if one could still be in there. */
function copyOf({ app, toml, settings, lists }: ConfigFile) {
  const own = JSON.stringify(settings);
  const names = namesFor(
    variableForm(app, lists[0].name) ?? toFillIn,
    [...own.matchAll(VARIABLE)].map(([, name]) => name),
  );
  const cleaned = lists.map((list) => ({
    ...list,
    servers: Object.fromEntries(
      Object.entries(list.servers).map(([name, server]) => [
        name,
        clean("", server, names.of(name)),
      ]),
    ),
  }));
  const isClean = cleaned.every(({ servers }) =>
    Object.values(servers).every(
      (server) =>
        !isTable(server) ||
        (!mayHoldKey(server) &&
          keysOf(server, wordsOf(server), addressOf(server)).every(
            ({ verdict }) => verdict !== "key" && verdict !== "maybe",
          )),
    ),
  );
  const inputs = settings.inputs !== undefined && {
    inputs: clean("inputs", settings.inputs, names.of("inputs")),
  };
  const of = (list: ServerList) =>
    toml ? toToml([list.name], list.servers) : { [list.name]: list.servers };
  const projects = cleaned.filter(({ folder }) => folder !== undefined);
  const block = {
    ...inputs,
    ...Object.assign({}, ...cleaned.filter(({ folder }) => folder === undefined).map(of)),
    ...(projects.length && {
      projects: Object.fromEntries(projects.map((list) => [list.folder, of(list)])),
    }),
  };
  const copy = toml ? cleaned.map(of).join("\n\n") : JSON.stringify(block, null, 2);
  return { copy: isClean ? copy : "", hidden: names.count, cleaned };
}

export function checkConfig(input: string, chosen?: ConfigApp): ConfigReport {
  const nothing: ConfigReport = {
    app: chosen ?? "Claude Code",
    mistakes: [],
    servers: [],
    copy: "",
    hidden: 0,
  };
  const text = input.replace(/^\uFEFF/, "").trim();
  if (text.length > 100_000)
    return { ...nothing, problem: "This is too long. Paste only the part with the servers." };
  try {
    const file = readConfig(text, chosen);
    if (typeof file === "string") return { ...nothing, problem: file };
    const { copy, hidden, cleaned } = copyOf(file);
    const servers = cleaned.flatMap(({ name: list, servers: withoutKeys, folder }, i) =>
      Object.entries(file.lists[i].servers).map(([name, server]) => {
        const own = isTable(withoutKeys[name]) ? withoutKeys[name] : {};
        return {
          name,
          folder,
          words: wordsOf(own),
          url: addressOf(own) ?? "",
          ...checkServer(file, list, name, server),
        };
      }),
    );
    return { app: file.app, mistakes: file.mistakes, servers, copy, hidden };
  } catch {
    // Such as thousands of lists in each other.
    return {
      ...nothing,
      problem: "The check cannot read this. Paste only the part with the servers.",
    };
  }
}
