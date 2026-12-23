// Reads the file in which an app has its MCP servers: JSON, also with comments, or Codex's TOML.

import {
  parseJson,
  parseToml,
} from "../../../../integrations/plugin/skills/check-setup/scripts/parse.mjs";
import {
  entriesOf,
  isTable,
} from "../../../../integrations/plugin/skills/check-setup/scripts/values.mjs";

export const CONFIG_APPS = [
  "Claude Code",
  "Claude app",
  "Codex",
  "Cursor",
  "VS Code",
  "Devin",
  "Gemini CLI",
  "Zed",
] as const;
export type ConfigApp = (typeof CONFIG_APPS)[number];

type Table = Record<string, unknown>;
export type ServerList = {
  /** What the app calls the block with its servers. */
  name: string;
  servers: Table;
  /** The project that Claude Code keeps these for. */
  folder?: string;
};

export type ConfigFile = {
  app: ConfigApp;
  /** Whether somebody named the app. Otherwise the file shows it, more or less. */
  isChosen: boolean;
  toml: boolean;
  settings: Table;
  lists: ServerList[];
  /** Why the app does not read the whole file. */
  mistakes: string[];
};

const LIST_NAMES = ["mcpServers", "mcp_servers", "servers", "context_servers"];
/** The app's own name for its list, where it is not mcpServers. */
const LIST_OF: Partial<Record<ConfigApp, string>> = {
  Codex: "mcp_servers",
  Zed: "context_servers",
};
/** These refuse a comment, or a comma at the end of a list. */
const STRICT: ReadonlySet<ConfigApp> = new Set(["Claude Code", "Claude app"]);

const isServer = (value: unknown) =>
  isTable(value) &&
  ["command", "url", "serverUrl", "httpUrl"].some((key) => typeof value[key] === "string");

const TOKEN = /[ \t\r\n]*(?:("(?:\\.|[^"\\\n])*")|(-?\d[\d.eE+-]*|true|false|null)|([{}[\],:]))/y;

/** The line where a text stops being JSON. */
export function brokenLine(text: string): number {
  const open: string[] = [];
  let at = 0;
  // What can come next: a value, a name, the end of a block, a colon or a comma.
  let next = "value";
  while (next !== "nothing") {
    TOKEN.lastIndex = at;
    const [, quoted, word, sign = ""] = TOKEN.exec(text) ?? [];
    const block = open.at(-1);
    const isValue = next.startsWith("value") && (quoted || word);
    if (isValue || (next === "comma" && sign === (block === "{" ? "}" : "]"))) {
      if (!isValue) open.pop();
      next = open.length ? "comma" : "nothing";
    } else if (next.endsWith("or end") && sign === (block === "{" ? "}" : "]")) {
      open.pop();
      next = open.length ? "comma" : "nothing";
    } else if (next.startsWith("value") && (sign === "{" || sign === "[")) {
      open.push(sign);
      next = sign === "{" ? "name or end" : "value or end";
    } else if (next.startsWith("name") && quoted) next = "colon";
    else if (next === "colon" && sign === ":") next = "value";
    else if (next === "comma" && sign === ",") next = block === "{" ? "name" : "value";
    else break;
    at = TOKEN.lastIndex;
  }
  const start = at + (/^\s*/.exec(text.slice(at))?.[0].length ?? 0);
  return text.slice(0, start).split("\n").length;
}

const isJson = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** Spaces in place of comments, so that a line keeps its number. */
const withoutComments = (text: string) =>
  text.replace(/"(?:\\.|[^"\\\n])*(?:"|(?=\n)|$)|\/\/[^\n]*|\/\*[^]*?(?:\*\/|$)/g, (part) =>
    part.startsWith('"') ? part : part.replace(/[^\n]/g, " "),
  );

/** The app that a file belongs to, as far as the file shows it. */
function appOf(settings: Table, toml: boolean, text: string): ConfigApp {
  if (toml) return "Codex";
  if (isTable(settings.projects)) return "Claude Code";
  if (isTable(settings.context_servers)) return "Zed";
  if (isTable(settings.servers) && !isServer(settings.servers)) return "VS Code";
  if (/"(?:httpUrl|(?:ex|in)cludeTools)"/.test(text)) return "Gemini CLI";
  if (/"serverUrl"/.test(text)) return "Devin";
  if (/"type"\s*:\s*"local"/.test(text)) return "VS Code";
  // Claude Code needs the "type" of an address.
  const isUntyped = [settings, ...entriesOf(settings.mcpServers ?? settings).map(([, one]) => one)]
    .filter(isTable)
    .some(({ url, type }) => typeof url === "string" && type === undefined);
  return isUntyped || /\$\{env:/.test(text) ? "Cursor" : "Claude Code";
}

/** What a text holds, or a sentence that says why nobody can read it. */
export function readConfig(input: string, chosen?: ConfigApp): ConfigFile | string {
  const text = input.replace(/^\uFEFF/, "").trim();
  if (!text) return "Paste a config first.";
  const toml = /^(?:#[^\n]*\n\s*)*(?:\[{1,2}[\w."-]|[\w-]+\s*=)/.test(text);
  if (!toml && !/^(?:[{["]|\/[/*])/.test(text))
    return "This is no config. One begins with {, or with [mcp_servers.name] for Codex.";
  // A guide often shows the part between the braces alone.
  const bare = !toml && text.startsWith('"');
  const whole = bare ? `{${text.replace(/,$/, "")}}` : text;
  let settings: unknown;
  try {
    settings = toml ? parseToml(whole) : parseJson(whole);
  } catch (error) {
    const line = toml
      ? /line \d+/.exec(String(error))?.[0]
      : `line ${brokenLine(withoutComments(whole))}`;
    return `There is a mistake in ${line ?? "the file"}, so no app can read it. Often a comma, a quote or a bracket is missing there or just before.`;
  }
  if (!isTable(settings)) return "A config is a block in { }.";

  const app = chosen ?? appOf(settings, toml, whole);
  const mistakes: string[] = [];
  if (bare) mistakes.push("In the file, this stands between { and }.");
  if (!toml && STRICT.has(app) && !isJson(whole))
    mistakes.push(
      `${app === "Claude app" ? "The Claude app" : app} does not read a file with a comment or with a comma after the last item. Look at line ${brokenLine(whole)}.`,
    );

  const lists: ServerList[] = LIST_NAMES.flatMap((name) => {
    const servers = settings[name];
    return isTable(servers) && !isServer(servers) ? [{ name, servers }] : [];
  });
  // Claude Code has the servers of each project in ~/.claude.json, too.
  for (const [folder, project] of entriesOf(settings.projects))
    if (isTable(project) && entriesOf(project.mcpServers).length)
      lists.push({ name: "mcpServers", servers: project.mcpServers as Table, folder });
  const own = LIST_OF[app] ?? "mcpServers";
  if (!lists.length) {
    const servers = isServer(settings)
      ? { server: settings }
      : entriesOf(settings).length && entriesOf(settings).every(([, value]) => isServer(value))
        ? settings
        : undefined;
    if (!servers)
      return `There are no servers here. Most apps have them in a block "mcpServers", VS Code also in "servers", Zed in "context_servers" and Codex in tables such as [mcp_servers.name].`;
    mistakes.push(
      isServer(settings)
        ? `In the file, a server has a name and stands in a block "${own}".`
        : `In the file, the servers stand in a block "${own}".`,
    );
    lists.push({ name: own, servers });
  } else if (!lists.some(({ name }) => name === own || (app === "VS Code" && name === "servers")))
    mistakes.push(
      `${app === "Claude app" ? "The Claude app" : app} looks for its servers in "${own}". Here they stand in "${lists[0].name}".`,
    );
  return { app, isChosen: Boolean(chosen), toml, settings, lists, mistakes };
}
