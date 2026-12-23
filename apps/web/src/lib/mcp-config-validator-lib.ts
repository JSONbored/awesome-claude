import { isPinnedPackageSpec, parsePackageSpec } from "@heyclaude/registry/package-spec";

import { getServerSanitization } from "./mcp-config-validator-server-sanitize";
import { SECRET_VALUE_PATTERN } from "./mcp-config-validator-constants";

// Names of settings that hold a key or a password, and those that only sound like it, such as
// TOKEN_URL, AUTH_METHOD or GIT_AUTHOR. "env" itself is a mistake: text in place of a block.
const KEY_NAME_PATTERN =
  /(?:^|[^a-z])(?:key|pass|pat|pwd|jwt|sig(?:nature)?)$|(?:access|api)[_-]?(?:key|hash)|auth(?!or(?!iz))|bearer|connection[_-]?string|cookie|credential|^env$|pass(?:word|wd|phrase)|pat[_-]value|secret|session[_-]?string|token/i;
const OTHER_NAME_PATTERN =
  /^(?:no|disable|skip)[_-]|[_-](?:arn|dir|domain|enabled|endpoint|file|host|id|limit|method|mode|name|path|port|provider|region|scopes?|timeout|ttl|type|ur[il])$/i;
// The name of a variable, as an app replaces it: ${NAME}, ${env:NAME} in Cursor, or
// ${input:name} in VS Code. One with a default, ${NAME:-value}, can hold a key.
const VARIABLE_PATTERN = /\$\{(?:(?:env:)?[A-Z_][A-Z0-9_]*|input:[\w-]+)\}/i;
const PLACEHOLDER_PATTERN =
  /your[_-]|replace[_-]|INSERT_|<[^<>]+>|\bxxx\b|x{4}|\bTODO\b|change[_-]?me|\.{3}|…|path[/\\_]to\b|path_to_|[/\\]username[/\\]/i;
/** A name that a guide has in place of the value, such as LOCAL_GATEWAY_URL or `Bearer MY_TOKEN`. */
const PLACEHOLDER_NAME_PATTERN =
  /^(?:Bearer )?[A-Z][A-Z\d]*(?:_[A-Z\d]+)*_(?:KEY|TOKEN|SECRET|PASSWORD|URL|PATH|FILE|DIR|ID|NAME|HERE)$/;
/** A switch, a kind of sign-in, or a path. */
const PLAIN_PATTERN =
  /^(?:true|false|none|null|basic|bearer|oauth2?|(?:~|\.{0,2})\/(?:[\w.@ -]+\/)+[\w.@ -]*|[a-z]:[\\/].*)$/i;
/** `postgres://me:password@host`. The password can have a colon or an @ of its own. */
const ADDRESS_PASSWORD_PATTERN = /\b([a-z][a-z\d+.-]{0,30}:\/\/[^\s:/?#@]*:)([^\s/?#]+)(?=@)/gi;
const ADDRESS_PATTERN = /^[a-z][a-z\d+.-]*:\/\//i;
const SHELL_OPERATOR_PATTERN = /&&|\|\||[;|`<>]|\$\(/;

const isPlaceholder = (value: string) =>
  PLACEHOLDER_PATTERN.test(value) || PLACEHOLDER_NAME_PATTERN.test(value);
const isOpen = (value: string) => VARIABLE_PATTERN.test(value) || isPlaceholder(value);

/** `apiKey` as `api_Key`. */
const inWords = (name: string) => name.replace(/([a-z\d])([A-Z])/g, "$1_$2");
const namesKey = (name: string) =>
  KEY_NAME_PATTERN.test(inWords(name)) && !OTHER_NAME_PATTERN.test(inWords(name));

function holdsKey(name: string, value: string) {
  if (!value || isPlaceholder(value)) return false;
  if (SECRET_VALUE_PATTERN.test(value)) return true;
  if (!namesKey(name) || isOpen(value) || PLAIN_PATTERN.test(value)) return false;
  // MAX_TOKENS is a limit.
  return !(/token/i.test(name) && /^\d{1,7}$/.test(value));
}

export type McpConfigServerReport = {
  name: string;
  transport: "stdio" | "remote" | "unknown";
  command?: string;
  /** Without the keys that they held. */
  args: string[];
  url?: string;
  packageName?: string;
  errors: string[];
  warnings: string[];
};

export type McpConfigValidation = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  servers: McpConfigServerReport[];
  fixedConfigText: string;
  redactedSecretCount: number;
};

export type SanitizedValue = {
  value: unknown;
  redactedCount: number;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function resolveRedactionPlaceholder(rawKey: string) {
  const name = inWords(rawKey)
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");
  return name.replace(/^_+/, "") || "SECRET";
}

const variable = (name: string) => `\${${resolveRedactionPlaceholder(name)}}`;

export function redactEnvValue(key: string, value: unknown) {
  const text = String(value ?? "");
  if (holdsKey(key, text)) return variable(key);
  return text.replace(ADDRESS_PASSWORD_PATTERN, (all, before: string, password: string) =>
    isOpen(password) ? all : `${before}\${PASSWORD}`,
  );
}

const decoded = (text: string) => new URLSearchParams(`value=${text}`).get("value") ?? "";

/** An address without the keys in its query, and without the name and password before its host. */
export function redactUrlValue(value: string) {
  const open = value
    .replace(
      /^(https?:\/\/)([^\s:/?#@]*)(:[^\s/?#]*)?@/i,
      (all, scheme: string, name: string, password = "") =>
        isOpen(name + password)
          ? all
          : `${scheme}${name && "${URL_USERNAME}"}${password && ":${URL_PASSWORD}"}@`,
    )
    .replace(/([?&#])([^=&#]*)=([^&#]*)/g, (all, sign: string, name: string, held: string) =>
      holdsKey(decoded(name), decoded(held)) ? `${sign}${name}=${variable(decoded(name))}` : all,
    );
  const redacted = redactEnvValue("url", open);
  return { value: redacted, redactedCount: redacted === value ? 0 : 1 };
}

/** A block that is text, such as the headers in the setting of a server. */
function redactBlockText(text: string): string {
  try {
    const block: unknown = JSON.parse(text);
    if (typeof block === "string") {
      const redacted = redactBlockText(block);
      return redacted === block ? text : JSON.stringify(redacted);
    }
    const safe = isRecord(block) ? sanitizeConfigValue("", block) : undefined;
    return safe?.redactedCount ? JSON.stringify(safe.value) : text;
  } catch {
    return text;
  }
}

/** `--token=abc`, `Authorization: Bearer abc` or `--env=TOKEN=abc` without the key. */
function redactNamedValue(text: string, inner = false): string {
  const [, name, sign, held] = /^([^=:\s]+)(=|:\s*)(?!\/\/)(.+)$/s.exec(text) ?? [];
  if (!name) return text;
  if (!inner) {
    const safe = ADDRESS_PATTERN.test(held)
      ? redactUrlValue(held).value
      : redactNamedValue(held, true);
    if (safe !== held) return `${name}${sign}${safe}`;
  }
  // `ghcr.io/me/auth:1.2` is an image and `auth:/data` a folder, not a header.
  if (sign !== "=" && (/[^\w-]/.test(name) || /^(?:latest$|v?\d[\w.-]*$|\/)/.test(held)))
    return text;
  if (!holdsKey(name, held)) return text;
  const kind = sign === "=" ? "" : (/^(?:Bearer|Basic|Token)\s+/i.exec(held)?.[0] ?? "");
  return `${name}${sign}${kind}${variable(name)}`;
}

export function redactArgValue(value: string) {
  const text = value.trim();
  if (ADDRESS_PATTERN.test(text)) return redactUrlValue(text);
  const named = redactNamedValue(text);
  const redacted = named === text ? redactEnvValue("", redactBlockText(text)) : named;
  return redacted === text ? { value, redactedCount: 0 } : { value: redacted, redactedCount: 1 };
}

/** The name behind a flag such as `--api-key`, whose key is the next argument. */
export function splitArgPlaceholder(value: string) {
  const name = /^-+([\w-]+)$/.exec(value.trim())?.[1] ?? "";
  return namesKey(name) ? resolveRedactionPlaceholder(name) : "";
}

export function redactArgArray(values: unknown[]): SanitizedValue {
  let redactedCount = 0;
  let pendingPlaceholder = "";
  const sanitizedItems = values.map((item) => {
    if (typeof item !== "string") {
      pendingPlaceholder = "";
      const sanitized = sanitizeConfigValue("args", item);
      redactedCount += sanitized.redactedCount;
      return sanitized.value;
    }

    const normalized = item.trim();
    if (pendingPlaceholder && !normalized.startsWith("-") && holdsKey(pendingPlaceholder, item)) {
      const name = pendingPlaceholder;
      redactedCount += 1;
      pendingPlaceholder = "";
      return variable(name);
    }

    const sanitized = redactArgValue(item);
    redactedCount += sanitized.redactedCount;
    pendingPlaceholder = splitArgPlaceholder(item);
    return sanitized.value;
  });
  return { value: sanitizedItems, redactedCount };
}

export function sanitizeConfigValue(key: string, value: unknown): SanitizedValue {
  if (Array.isArray(value)) {
    if (key.toLowerCase() === "args") return redactArgArray(value);
    let redactedCount = 0;
    const sanitizedItems = value.map((item) => {
      const sanitized = sanitizeConfigValue(key, item);
      redactedCount += sanitized.redactedCount;
      return sanitized.value;
    });
    return { value: sanitizedItems, redactedCount };
  }

  if (isRecord(value)) {
    let redactedCount = 0;
    const entries = Object.entries(value).map(([entryKey, entryValue]) => {
      const sanitized = sanitizeConfigValue(entryKey, entryValue);
      redactedCount += sanitized.redactedCount;
      return [entryKey, sanitized.value];
    });
    return { value: Object.fromEntries(entries), redactedCount };
  }

  if (typeof value !== "string") {
    // A number can be a password, too.
    const redacted = redactEnvValue(key, value);
    return redacted === String(value ?? "")
      ? { value, redactedCount: 0 }
      : { value: redacted, redactedCount: 1 };
  }
  if (key === "args") return redactArgValue(value);
  if (/url$/i.test(key) || ADDRESS_PATTERN.test(value)) return redactUrlValue(value);
  // Some write the whole line into the command.
  const redacted =
    key === "command"
      ? asStringArray(redactArgArray(value.split(" ")).value)
          .join(" ")
          .replace(new RegExp(SECRET_VALUE_PATTERN, "g"), "${SECRET}")
      : redactEnvValue(key, redactBlockText(value));
  return { value: redacted, redactedCount: redacted === value ? 0 : 1 };
}

/** The names of the settings that held a key, such as a variable, a header or "args". */
export function keyPlaces(raw: unknown, safe: unknown, name = ""): string[] {
  if (Array.isArray(raw) && Array.isArray(safe))
    return raw.flatMap((item, index) => keyPlaces(item, safe[index], name));
  if (isRecord(raw) && isRecord(safe))
    return Object.keys(raw).flatMap((key) => keyPlaces(raw[key], safe[key], key));
  return raw === safe ? [] : [name];
}

// An image with a namespace, and the options of `docker run` that take the next word.
const DOCKER_IMAGE =
  /^(?:[a-z\d-]+(?:\.[a-z\d-]+)+(?::\d+)?\/)?[a-z\d][\w.-]*(?:\/[a-z\d][\w.-]*)+(?::[\w.-]+)?(?:@sha256:[\da-f]+)?$/;
const DOCKER_VALUE_OPTION =
  /^(?:-[eevpuwlmh]|--(?:env|env-file|volume|publish|user|workdir|label|memory|hostname|name|network|net|mount|platform|entrypoint|add-host|cpus|pull|restart|cap-add|cap-drop|security-opt|tmpfs|ulimit|dns|gpus|log-driver))$/;
// The options of the other runners that do so. After `--from`, uvx has the package itself.
const RUNNER_VALUE_OPTION =
  /^(?:-[cw]|--(?:call|python|with|with-editable|with-requirements|index|index-url|default-index|extra-index-url|registry|cache))$/;
const PACKAGE_OPTION = /^--(?:from|package|spec)=(.+)$/;

/** What `docker run` starts. The name behind `-e` is a variable, not the image. */
function dockerImage(args: string[]) {
  const words = args.filter((_, index) => !DOCKER_VALUE_OPTION.test(args[index - 1] ?? ""));
  return words.find((word) => DOCKER_IMAGE.test(word)) ?? firstPackageOperand(words);
}

/**
 * What the arguments of a runner begin with, apart from its options. The package stands before
 * its own arguments, whether `--` separates them or not.
 */
export function firstPackageOperand(args: string[]) {
  for (const [index, arg] of args.entries()) {
    const named = PACKAGE_OPTION.exec(arg)?.[1];
    if (named) return named;
    if (arg && !arg.startsWith("-") && !RUNNER_VALUE_OPTION.test(args[index - 1] ?? "")) return arg;
  }
  return "";
}

export function commandName(command: string) {
  const base =
    command
      .trim()
      .split(/[\\/]/)
      .pop()
      ?.replace(/^["']|["']$/g, "")
      .toLowerCase() || "";
  return base.replace(/\.(?:bat|cmd|com|exe|ps1)$/i, "");
}

/** The programs that fetch a package and start it, with the words that tell them to. */
const RUNNERS = new Map([
  ["npx", []],
  ["uvx", []],
  ["bunx", []],
  ["pnpm", ["dlx"]],
  ["yarn", ["dlx"]],
  ["npm", ["exec", "x"]],
  ["pipx", ["run"]],
  ["docker", ["run"]],
]);

/** The runner and what follows its own words. On Windows, `cmd /c` starts it. */
function runnerOf(command: string, args: string[]) {
  let name = commandName(command);
  let rest = args;
  if (name === "cmd" && /^\/[ck]$/i.test(args[0] ?? "")) {
    name = commandName(args[1] ?? "");
    rest = args.slice(2);
  }
  const words = RUNNERS.get(name);
  if (!words) return undefined;
  if (!words.length) return { name, label: name, rest };
  // `docker mcp gateway run` starts no image.
  const at = rest.findIndex((arg) => !arg.startsWith("-"));
  return words.includes(rest[at])
    ? { name, label: `${name} ${words[0]}`, rest: rest.slice(at + 1) }
    : undefined;
}

export function packageRunnerName(command: string, args: string[]) {
  return runnerOf(command, args)?.label ?? "";
}

export function packageFromRunner(command: string, args: string[]) {
  const runner = runnerOf(command, args);
  if (!runner) return "";
  return runner.name === "docker" ? dockerImage(runner.rest) : firstPackageOperand(runner.rest);
}

const GIT_PATTERN = /^(?:git\+|git:|git@|github:|gitlab:)|^[\w-]+\/[\w.-]+(?:#|$)|\.git(?:[@#]|$)/i;
const MOVING_REF = /^(?:main|master|dev|develop|latest|head|stable|next)$/i;

/**
 * How a package is written with a fixed version, or "" where it has one or cannot have one:
 * a number for npm and PyPI, a tag or a digest for an image, a tag or a commit for Git.
 */
export function withFixedVersion(runner: string, spec: string, args: string[] = []) {
  if (!spec || PLACEHOLDER_PATTERN.test(spec)) return "";
  if (runner === "docker run") {
    const [, image = spec, tag = "", digest] =
      /^(.+?)(?::([\w.-]+))?(@sha256:[\da-f]+)?$/.exec(spec) ?? [];
    return digest || /\d\.\d|\d{8}|^(?:sha-)?[\da-f]{7,40}$/.test(tag) ? "" : `${image}:x.y.z`;
  }
  const python = runner === "uvx" || runner === "pipx run";
  if (GIT_PATTERN.test(spec)) {
    const mark = python ? "@" : "#";
    const path = python ? spec.split("#")[0] : spec;
    const at = path.lastIndexOf(mark);
    const ref = at > path.lastIndexOf("/") ? path.slice(at + 1) : "";
    if (ref && !MOVING_REF.test(ref)) return "";
    return `${ref ? path.slice(0, at) : path}${mark}TAG`;
  }
  if (python) {
    const [, name, version] =
      /^([\w.-]+(?:\[[\w,.-]+\])?)(?:(?:==|@)(\d[\w.!+]*)$)?/.exec(spec) ?? [];
    // Behind `--from`, uvx reads `name==1.2.3` alone.
    const mark = runner === "uvx" && !args.some((arg) => arg.startsWith("--from")) ? "@" : "==";
    return !name || version ? "" : `${name}${mark}x.y.z`;
  }
  const name = parsePackageSpec(spec)?.name;
  return !name || isPinnedPackageSpec(spec) ? "" : `${name}@x.y.z`;
}

export function isLocalMcpHost(hostname: string) {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host === "0.0.0.0") {
    return true;
  }
  const ipv4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  return Boolean(ipv4 && Number(ipv4[1]) === 127);
}

/** Where an app keeps its servers: most of them, VS Code, and Zed. */
const SERVER_LISTS = ["mcpServers", "servers", "context_servers"];

export function extractServers(payload: unknown) {
  if (!isRecord(payload)) {
    return { list: "mcpServers", servers: {}, rootError: "A config is a block in { }." };
  }
  for (const list of SERVER_LISTS) {
    const servers = payload[list];
    // A single server can be called "servers", too.
    if (isRecord(servers) && typeof (servers.command ?? servers.url) !== "string")
      return { list, servers, wrapped: false };
  }
  const directServerShape =
    Object.keys(payload).length > 0 &&
    Object.values(payload).every(
      (value) => isRecord(value) && ("command" in value || "url" in value),
    );
  if (directServerShape) return { list: "mcpServers", servers: payload, wrapped: true };
  return {
    list: "mcpServers",
    servers: {},
    rootError:
      'There are no servers here. Most apps have them in a block "mcpServers", VS Code in "servers" and Zed in "context_servers".',
  };
}

const PROGRAM_WITH_ARGUMENTS =
  /^(npx|uvx|bunx|npm|pnpm|yarn|bun|deno|node|python3?|uv|pipx|docker)\s+\S/i;
/** `cmd /c` alone is how Windows starts a program. */
const SHELL_LINE_PATTERN =
  /^(?:sh|bash|zsh|fish|powershell|pwsh) .*?-(?:\w*c|command|enc\w*)\b|^cmd \/[ck]\b.*(?:&|\|)/i;

function addressOf(url: string) {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

/** The mistakes of a server's block, which keep an app from starting it. */
function mistakesOf(raw: Record<string, unknown>, command: string, args: string[], url: string) {
  const mistakes: string[] = [];
  const program = PROGRAM_WITH_ARGUMENTS.exec(command)?.[1];
  const runner = packageRunnerName(command, args);
  if (raw.command !== undefined && typeof raw.command !== "string")
    mistakes.push("The command has to be one text in quotes. Its arguments go into args.");
  else if (!command && !url) mistakes.push("There is neither a command nor an address.");
  else if (program)
    mistakes.push(`Only "${program}" goes into the command. The rest belongs in args.`);
  else if (SHELL_OPERATOR_PATTERN.test(command) && !isPlaceholder(command))
    mistakes.push("The command has to be one program. An app does not read signs such as && here.");
  if (raw.args !== undefined && !Array.isArray(raw.args))
    mistakes.push("args has to be a list in [ ].");
  else if (Array.isArray(raw.args) && args.length !== raw.args.length)
    mistakes.push("Each of the args has to be a text in quotes, also a number.");
  else if (runner && !packageFromRunner(command, args))
    mistakes.push(`The args do not say what ${runner} should start.`);
  if (raw.env !== undefined && !isRecord(raw.env))
    mistakes.push("env has to be a block in { }, with a name and a value for each variable.");
  // What a variable holds, only the app knows.
  if (
    url &&
    !url.includes("${") &&
    !isPlaceholder(url) &&
    !/^(?:https?|wss?):$/.test(addressOf(url)?.protocol ?? "")
  )
    mistakes.push("The address is not complete. It begins with https://.");
  return mistakes;
}

/** `list` is the block that the servers stand in, because the apps differ in what they ask for. */
export function validateServer(name: string, raw: unknown, list = "mcpServers") {
  if (!isRecord(raw)) {
    return {
      name: name.trim() || name,
      transport: "unknown" as const,
      args: [],
      errors: ["Here should be a block in { }, with a command or an address."],
      warnings: [],
      sanitized: {},
      redactedSecretCount: 0,
    };
  }

  const { sanitizedRawValue: sanitized, redactedSecretCount } = getServerSanitization(raw);
  const textOf = (block: Record<string, unknown>, key: string) => {
    const value = block[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const command = textOf(raw, "command");
  // Windsurf and Gemini CLI have names of their own for the address.
  const addressKey = ["url", "serverUrl", "httpUrl"].find((key) => textOf(raw, key)) ?? "url";
  const url = textOf(raw, addressKey);
  const args = asStringArray(raw.args);
  const safeArgs = asStringArray(sanitized.args);
  const settings = [raw.env, raw.headers].flatMap((block) =>
    isRecord(block) ? Object.entries(block) : [],
  );
  const warnings: string[] = [];

  if (!/^[\w-]+$/.test(name))
    warnings.push("Claude Code wants only letters, numbers, hyphens and underscores in this name.");

  const runner = packageRunnerName(command, safeArgs);
  const packageName = packageFromRunner(command, safeArgs);
  const fixed = withFixedVersion(runner, packageName, safeArgs);
  if (fixed)
    warnings.push(
      `${packageName} has no fixed version, so ${runner} can start a release that you have not looked at. Name one, as in ${fixed}.`,
    );
  else if (/^https?:/.test(packageName) && !/\d\.\d/.test(packageName))
    warnings.push(`${runner} loads the server from an address, and what is there can change.`);
  if (!runner && SHELL_LINE_PATTERN.test([commandName(command), ...args].join(" ")))
    warnings.push(
      "This runs a line in a shell. Read it first, because it can do all that you can.",
    );

  const address = addressOf(url);
  if (address && /^(?:http|ws):$/.test(address.protocol) && !isLocalMcpHost(address.hostname))
    warnings.push("The address has no https, so others on the way can read what you send.");
  const typed = raw.type !== undefined || raw.transport !== undefined;
  if (url && !command && !typed && addressKey === "url" && list === "mcpServers")
    warnings.push(
      `Claude Code leaves out a server with an address and no type. Add "type": "${/\/sse\/?$/.test(url) ? "sse" : "http"}".`,
    );

  for (const place of new Set(keyPlaces(raw, sanitized))) {
    if (place === "env" && !isRecord(raw.env)) continue;
    const subject =
      { args: "An argument", command: "The command", [addressKey]: "The address" }[place] ?? place;
    warnings.push(`${subject} holds a key or a password in plain text.`);
  }
  for (const [key, value] of settings)
    if (typeof value === "number" || typeof value === "boolean")
      warnings.push(`${key} is not in quotes, and some apps take only text here.`);
  for (const [place, value] of [
    ["The command", command],
    ["The address", url],
    ...safeArgs
      // The word behind -e is the name of a variable.
      .filter((_, index) => !/^(?:-e|--env)$/.test(safeArgs[index - 1] ?? ""))
      .map((arg) => [`The argument ${arg}`, arg]),
    ...settings,
  ])
    if (typeof value === "string" && isPlaceholder(value))
      warnings.push(`${place} still has a placeholder. Put your own value there.`);

  return {
    name: name.trim() || name,
    transport: url ? ("remote" as const) : command ? ("stdio" as const) : ("unknown" as const),
    command: textOf(sanitized, "command"),
    args: safeArgs,
    url: textOf(sanitized, addressKey),
    packageName,
    errors: mistakesOf(raw, command, args, url),
    warnings: [...new Set(warnings)],
    sanitized,
    redactedSecretCount,
  };
}
