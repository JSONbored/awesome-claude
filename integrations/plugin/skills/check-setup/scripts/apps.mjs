// What the apps make of a server's settings. Tried out with Claude Code 2.1.355
// and Codex 0.179. For Cursor and VS Code it is what their documentation says.

import { entriesOf, isTable, listOf } from "./values.mjs";

const LISTS = ["mcpServers", "mcp_servers", "servers"];
const WEB_TYPE = /^(?:http|sse|ws|streamable-http)$/;
const OWN_NAMES =
  /^(?:workspace|claude-in-chrome|computer-use|Claude Preview|Claude Browser)$/;
const isText = (value) => typeof value === "string" && value !== "";

/** Whether a file has a list of servers, but under another app's name. */
export const usesWrongList = (settings, name) =>
  settings[name] === undefined &&
  LISTS.some((list) =>
    entriesOf(settings[list]).some(
      ([, server]) => isTable(server) && (server.command || server.url),
    ),
  );

/** Why an app does not take a server, or undefined. */
export function mistakeIn(app, name, server) {
  const { type, url, command, args, env, headers, http_headers } = server;
  if (app === "Claude app")
    return url && !command
      ? "a web address belongs under Connectors in the app"
      : undefined;
  if (app !== "Claude Code" && app !== "Codex") return undefined;

  if (app === "Codex") {
    if (command && url) return 'it has a "command" and a "url"';
    if (!command && !url) return 'there is no "command" and no "url"';
    if (server.bearer_token) return '"bearer_token" is not allowed';
  } else {
    if (OWN_NAMES.test(name)) return "Claude Code keeps this name for itself";
    if (type !== undefined && type !== "stdio" && !WEB_TYPE.test(type))
      return 'its "type" is unknown';
    if (!type && url && !command) return 'there is no "type"';
    if (WEB_TYPE.test(type ?? "") && !isText(url)) return 'there is no "url"';
    if (!WEB_TYPE.test(type ?? "") && !isText(command))
      return 'there is no "command"';
  }
  if (args !== undefined && !Array.isArray(args))
    return '"args" has to be a list';
  if (listOf(args).some((one) => typeof one !== "string"))
    return 'a number in "args" has to stand in quotes';
  const [bad] =
    [env, headers, http_headers]
      .flatMap(entriesOf)
      .find(([, value]) => typeof value !== "string") ?? [];
  return bad ? `the value of ${bad} has to stand in quotes` : undefined;
}

/** A setting that the app reads over, or undefined. */
export function ignoredSetting(app, server) {
  if (app === "Codex" && server.headers)
    return 'use "http_headers", not "headers"';
  if (app === "Claude Code" && server.disabled === true)
    return '"disabled" does nothing, turn the server off under /mcp';
  return undefined;
}

/** The texts in a server's settings, each with the words for its place. */
const textsOf = ({ command, args, env, headers, http_headers, url }) =>
  [
    ["the command", command],
    ...listOf(args).map((value, i) => [`argument ${i + 1}`, value]),
    ...entriesOf(env),
    ...[headers, http_headers]
      .flatMap(entriesOf)
      .map(([name, value]) => [`header ${name}`, value]),
    ["the web address", url],
  ].filter(([, value]) => typeof value === "string");

/** Whether a text is a line for a shell, and not one value. */
const isLine = ([where, value]) =>
  /^argument/.test(where) && /\s/.test(value.trim());

/** Where a value starts or ends with a space or a line break. */
export const hiddenSpaces = (server) =>
  textsOf(server)
    .filter(([, value]) => value !== value.trim())
    // The text of a key file ends in a line break, too.
    .filter((text) => !isLine(text) && !/\n/.test(text[1].trim()))
    .map(([where]) => where);

const NAMES = /\$\{(?:env:)?([A-Za-z_]\w*)(?::-[^{}]*)?\}/g;
/** Whether mcp-remote puts in every variable of an argument, from its `env`. */
const takesOwn = ({ env, args }, [where, value]) => {
  const names = [...value.matchAll(NAMES)].map(([, name]) => name);
  return (
    listOf(args).some((word) => /^mcp-remote(?:@|$)/.test(word)) &&
    /^argument/.test(where) &&
    names.length > 0 &&
    names.every((name) => Object.hasOwn(env ?? {}, name))
  );
};

const UPPER_CASE = /\$\{[A-Z_][A-Z\d_]*(?::-[^{}]*)?\}/;
// The forms of a variable that an app passes on as they are.
const WRONG_FORM = {
  "Claude Code": /\$\{(?:env|input):/,
  "Claude app": /\$\{\w/,
  Codex: /\$\{\w/,
  Cursor: UPPER_CASE,
  "VS Code": UPPER_CASE,
};

/** Where a variable is written in a way that the app does not replace. */
export const wrongVariables = (app, server) =>
  WRONG_FORM[app]
    ? textsOf(server)
        // A shell replaces them itself.
        .filter((text) => !isLine(text) && !takesOwn(server, text))
        .filter(
          ([, value]) =>
            WRONG_FORM[app].test(value) ||
            /^(?:Bearer )?\$[A-Za-z_]\w*$/.test(value),
        )
        .map(([where]) => where)
    : [];

/** The variables that Claude Code replaces in a server's settings. */
export const variablesIn = (server) => [
  ...new Set(
    textsOf(server)
      .filter((text) => !takesOwn(server, text))
      .flatMap(([, value]) =>
        [...value.matchAll(/\$\{([A-Za-z_]\w*)\}/g)].map(([, name]) => name),
      ),
  ),
];
