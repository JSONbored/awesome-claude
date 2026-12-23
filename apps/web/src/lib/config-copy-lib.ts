// Takes the keys out of a server's settings, so that somebody can show them to others. In doubt it
// takes out too much: a name in place of a harmless value does no harm, and a key that stays does.

import {
  IS_PATH,
  isKeyName,
  isPlainValue,
  isPublicName,
  isRandom,
  isReference,
  judgeOrHide,
  NAME_OF_KEY,
} from "../../../../integrations/plugin/skills/check-setup/scripts/keys.mjs";
import {
  DOUBLE,
  PRINTED,
} from "../../../../integrations/plugin/skills/check-setup/scripts/runs.mjs";
import {
  isTable,
  textsIn,
} from "../../../../integrations/plugin/skills/check-setup/scripts/values.mjs";

/** What stands in place of a value, such as `${API_KEY}`. */
export type Placeholder = (name: string, value: string) => string;

const variableName = (name: string) =>
  name
    .replace(/^\$env:/i, "")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toUpperCase()
    .replace(/[^A-Z\d]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(?=\d)/, "_") || "SECRET";

/**
 * Names for the values that go. Each value gets its own, so that no service is sent the key of
 * another one, and none of those in `used`.
 */
export function namesFor(form: (name: string) => string, used: string[]) {
  // Most computers have these already.
  const taken = new Map(["HOME", "PATH", "PWD", "USER", ...used].map((name) => [name, ""]));
  const names = { count: 0, of: (_server: string): Placeholder => form };
  names.of = (server) => (setting, value) => {
    names.count++;
    const own = variableName(setting);
    let name = own;
    for (let n = 1; (taken.get(name) ?? value) !== value; n++)
      name = n === 1 ? `${variableName(server)}_${own}` : `${own}_${n}`;
    taken.set(name, value);
    return form(name);
  };
  return names;
}

const FILE = /[/\\][^/\\]+\.[a-z]{1,5}$/i;
// The digest of an image, and the commit of a repository.
const FIXED = /@sha256:[\da-f]{64}$|[#@][\da-f]{40}$/;
const VERSION = /^((?:@[\w.~-]+\/)?[\w.~-]+)(?:@|==)\d+\.\d+[\w.+-]*$/;
/** Whether it changes between capitals, small letters and digits all the time, as no name does. */
const isMixed = (text: string) =>
  /^[\w+/=~-]{16,}$/.test(text) &&
  /[a-z]\d|\d[a-z]/i.test(text) &&
  (text.match(/[a-z](?=[A-Z\d])|[A-Z](?=[a-z\d])|\d(?=[a-z])/g)?.length ?? 0) > 5;
const hasRandomPart = (text: string) => isMixed(text) || text.split(/[^a-z\d]+/i).some(isRandom);
/** These often hold a login or a key, but SORT_KEY can be "name", and AUTH can be "disabled". */
const LOGIN_NAME = /(?:key|auth|authorization|bearer|credentials?)$/i;
const isNamed = (name: string) => isKeyName(name) || LOGIN_NAME.test(name);
/** Such as client_credentials, and not a key of letters alone. */
const WORDS =
  /^(?:[a-z][a-z]{0,15}|[A-Z][a-z]{0,15}|[A-Z]{2,16})(?:[-_]?[A-Z][a-z]{2,15}|[-_][a-z]{1,16}|_[A-Z]{1,16})*$/;
/** Such as mTLS and DeepL-Auth-Key. */
const WORD = /^[a-z][a-z_-]{0,15}$/i;
/** Whether it only has paths, and packages or images in one version. */
const isKnown = (value: string) =>
  FIXED.test(value) ||
  value.split(/[\s:;,|]+/).every(
    (part) =>
      // Not me/abc@db.example.com, which is a login.
      (FILE.test(part) && !/@(?:\/\/|[^/\\]*$)/.test(part)) ||
      (IS_PATH.test(part) && isPath(part)) ||
      !hasRandomPart(VERSION.exec(part)?.[1] ?? part),
  );
const SETTING_NAME = /^[A-Z]+(?:_[A-Z]+)+$/;
const OPEN =
  /^(?:<[^<>]*>|\[[^[\]]*\]|token|password|secret|todo|tbd)$|your|(?:^|[^a-z\d])x{3,}(?![a-z\d])|\.{3}|\u2026|change[-_ ]?me|replace|(?:insert|enter|paste|add)[-_ ]|[-_ ]here$/i;

/** Whether it is only what a guide writes in place of a key. */
const isOpen = (value: string) =>
  SETTING_NAME.test(value) || (OPEN.test(value) && !hasRandomPart(value));
/** A path with folders, or with the ending of a file. Some keys begin with a / as well. */
const isPath = (value: string) =>
  FILE.test(value) ||
  (!/[+=:]/.test(value.replace(/^[a-z]:/i, "")) &&
    (/^(?:~|\.|[a-z]:)/i.test(value) || value.split(/[/\\]/).length > 2));

const VARIABLES = /\$\{[^{}]+\}|\{env:[^{}]+\}/g;
/** What stands beside the variables of a value. */
const beside = (value: string) => value.replace(VARIABLES, "").trim();
/** `abc` for `user=; password=abc`. */
const withoutNames = (text: string) =>
  text.replace(/([\w.-]+)(\s*[=:](?!=))?|[\s,;&"']+/g, (_, word?: string, mark?: string) =>
    word && !mark ? word : " ",
  );

/** Whether one value has to go. */
function isSecret(name: string, whole: string): boolean {
  const value = whole.trim();
  const rest = beside(value);
  // user=${USER}; password=abc
  if (rest !== value) return /[\p{L}\p{N}]/u.test(rest) && isSecret(name, withoutNames(rest));
  // Nothing but quotes and brackets is a piece of code.
  if (/^[\s{}()[\]'",;]*$/.test(value) || isReference(value)) return false;
  const verdict = judgeOrHide(name, value);
  if (verdict === "key") return true;
  if (isOpen(value) || /client[-_]?id$/i.test(name)) return false;
  if (verdict === "placeholder") return true;
  if (/^\d{4,}$/.test(value)) return verdict === "hide" || /pin$/i.test(name);
  if (hasRandomPart(value)) return !isPublicName(name) && (isKeyName(name) || !isKnown(value));
  if (verdict !== "hide" || (IS_PATH.test(value) ? isPath(value) : isPlainValue(value)))
    return false;
  // Also a folder, as in Docker's -v auth:/data.
  return isKeyName(name) || ![WORDS, WORD].some((words) => words.test(value.replace(/^\//, "")));
}

const KIND = /^((?:bearer|basic|token|apikey|digest)\s+)(\S.*)$/is;
/** A whole value: one key, or one behind a word such as Bearer. */
function cleanValue(name: string, value: string, put: Placeholder) {
  const [, kind = "", rest = value] = KIND.exec(value) ?? [];
  return isSecret(name, rest) || (kind && isSecret("token", rest)) ? kind + put(name, rest) : value;
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    return text;
  }
};
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const CODE_HOST = /(?:^|\.)(?:github|githubusercontent|gitlab|bitbucket|codeberg)\.(?:com|org)$/i;

/** Whether the password of an address is one, whatever it looks like. */
function isPassword(password: string) {
  const rest = beside(password);
  if (rest !== password && !/[\p{L}\p{N}]/u.test(rest)) return false;
  return Boolean(rest) && !isReference(rest) && !isOpen(decoded(rest));
}

/** An address without its login, the keys in its query and the random parts of its path. */
function cleanAddress(text: string, put: Placeholder): string {
  const [first, ...others] = text.split(/,(?=[a-z][a-z\d+.-]*:\/\/)/i);
  if (others.length) return [first, ...others].map((one) => cleanAddress(one, put)).join(",");
  const [, scheme = "", all = ""] = /^([^:]+:\/\/)(.*)$/s.exec(text) ?? [];
  // The password of a database can have a / or a ? of its own.
  const isWeb = /^(?:git\+)?(?:https?|wss?|ssh|git):/i.test(scheme);
  // An @ behind ?name= is in a setting.
  const login = (isWeb ? /^[^/?#]*@/ : /^(?:(?!\?[\w.-]+=).)*@/s).exec(all)?.[0] ?? "";
  const [, host = "", path = "", query = ""] =
    /^([^/?#]*)([^?#]*)(.*)$/s.exec(all.slice(login.length)) ?? [];
  const [, user = "", colon = "", password = ""] = /^([^:]*)(:?)(.*)@$/s.exec(login) ?? [];
  const isCommit = (part: string) =>
    CODE_HOST.test(host) && /(?:^|@)[\da-f]{40}(?:\.|$)/.test(part);
  // sqlserver://host:1433;user=me;password=abc
  const settings = (part: string) =>
    part.replace(
      /([;,]\s*)([\w .-]+)=([^;,]*)/g,
      (whole, sign: string, key: string, value: string) =>
        isSecret(key.trim(), value) ? `${sign}${key}=${put(key.trim(), value)}` : whole,
    );
  return [
    scheme,
    isSecret("token", user) && (!colon || hasRandomPart(user)) && user !== "git"
      ? put("LOGIN", user)
      : user,
    colon,
    isPassword(password) ? put("PASSWORD", password) : password,
    login && "@",
    settings(host),
    settings(path)
      .split("/")
      .map((part) =>
        !isCommit(part) && (UUID.test(part) || hasRandomPart(part) || isSecret("", part))
          ? put("KEY", part)
          : part,
      )
      .join("/"),
    query.replace(
      /([?&#;])(?:([^=&#?;]*)(=)(?![=&]|$))?([^&#;]*)/g,
      (whole, sign: string, key = "", mark = "", value: string) =>
        !isCommit(value) &&
        // A + is a space there, and in a key it is a +.
        [decoded(value), ...(/%[\da-f]{2}/i.test(value) ? [] : [value])].some((one) =>
          isSecret(decoded(key), one),
        )
          ? sign + key + mark + put(decoded(key) || "KEY", value)
          : whole,
    ),
  ].join("");
}

const QUOTED = `"${DOUBLE}(?:"|$)|'[^']*(?:'|$)`;
const ADDRESS = `[a-z][a-z\\d+.-]*://(?:(?![;,]\\s*[\\w.-]+=)[^\\s"'\`])+`;
const VALUE = `(?:${QUOTED}|${ADDRESS}|${PRINTED}|[^\\s"'\`;&|=][^\\s"'\`;&|]*)`;
/** What a line consists of: a name with its value, an option before its value, or neither. */
const PARTS = new RegExp(
  [
    `((?:\\$env:)?-{0,2}[\\w.-]*\\w|"[\\w.-]+"|'[\\w.-]+')(\\s*=\\s*|\\s*:\\s*(?!//))((?:(?:bearer|basic)\\s+)?${VALUE})`,
    `(--?[\\w.-]{2,}|-u)(\\s+)((?!-|\\w+=["'$])${VALUE})`,
    `(${ADDRESS}|${QUOTED}|[^\\s"'\`;&|?,{([<][^\\s"'\`;&|?,]*)`,
  ].join("|"),
  "gis",
);

const LOGIN = /^(?!\+)([^\s:=,;]*):(\S+)$/;
const AT_HOST =
  /^(?![a-z][a-z\d+.-]*:\/\/)[^\s"']+(?=@(?!\d+\.\d+(?:\.\d+)?(?![.\d]))(?:(?:tcp|udp|unix)\(|localhost\b|[\w-]+(?:\.[\w-]+)+|[\w.-]+:\d{2,5}\b))/;
const DEFAULTS = /\$\{(\w+):-([^{}]+)\}/g;
const COMMANDS = new RegExp(PRINTED, "g");
const IS_COMMAND = new RegExp(`^${PRINTED}$`);

/** A text without its keys: a value, an address, a header, a block of JSON or a line of a shell. */
function cleanText(name: string, whole: string, put: Placeholder, depth = 0): string {
  // ${API_KEY:-abc} holds a key, too. The variable stays, without it.
  const text = whole
    .replace(DEFAULTS, (all, variable: string, fallback: string) => {
      if (!isSecret(name, fallback) && !isSecret(variable, fallback)) return all;
      put(variable, fallback);
      return `\${${variable}}`;
    })
    // Another line, which can have the name of a key: --secret=my-token
    .replace(COMMANDS, (all) => {
      const line = all.slice(2, -1);
      return `$(${cleanText("", line, (of, value) => (NAME_OF_KEY.test(value) ? value : put(of, value)), depth + 1)})`;
    });
  if (IS_COMMAND.test(text)) return text;
  const [, before = "", json] = /^\s*([\w.-]+=)?([{["].*)$/s.exec(text) ?? [];
  if (json) {
    try {
      const block: unknown = JSON.parse(json);
      const cleaned = JSON.stringify(clean(name, block, put));
      return cleaned === JSON.stringify(block) ? text : before + cleaned;
    } catch {
      // It only looks like JSON.
    }
  }
  if (/^[a-z][a-z\d+.-]*:\/\/\S+$/i.test(text)) return cleanAddress(text, put);
  // curl has -u me:abc, Docker has -u 1000:1000 or -u node:node, and date has -u +%H:%M.
  const [, user, password] = (/^(?:u|(?:proxy-)?user)$/i.test(name) && LOGIN.exec(text)) || [];
  if (user !== password && !/^\d+$/.test(user) && isPassword(password))
    return `${user}:${put("PASSWORD", password)}`;
  const [, header = "", gap = "", rest = ""] = /^([\w.-]+)(:\s*)(?!\/\/)(.+)$/s.exec(text) ?? [];
  if (isNamed(header) && depth < 5) return header + gap + cleanText(header, rest, put, depth + 1);
  const isOne = !/[\s"'=:;,]/.test(text) || depth > 4;
  if (isNamed(name) || isOne || KIND.test(text) || /PRIVATE KEY-----/.test(text)) {
    const cleaned = cleanValue(name, text, put);
    if (cleaned !== text || isOne) return cleaned;
  }
  // The name is for all of it, and not for each word.
  const own = isNamed(name) ? "" : name;

  return text.replace(
    PARTS,
    (part, setting, mark, value, option, space, next, word: string | undefined) => {
      const inside = (of: string, some: string) => {
        const [, quote = "", inner = some, end = ""] = /^(["'])(.*?)(\1?)$/s.exec(some) ?? [];
        const plain = quote === '"' ? inner.replace(/\\(["\\])/g, "$1") : inner;
        const cleaned = cleanText(of, plain, put, depth + 1);
        if (cleaned === plain) return some;
        return quote + (quote === '"' ? cleaned.replace(/["\\]/g, "\\$&") : cleaned) + end;
      };
      if (setting) {
        // me:abc@tcp(host:3306)/db, but not npm:name@1.2.3
        const [password] =
          (/:$/.test(mark) && !/^(?:npm|jsr|mailto)$/i.test(setting) && AT_HOST.exec(value)) || [];
        if (password && isPassword(password))
          return (
            setting + mark + put("PASSWORD", password) + inside("", value.slice(password.length))
          );
        return setting + mark + inside(setting.replace(/^-+|["']/g, ""), value);
      }
      if (option) return option + space + inside(option.replace(/^-+/, ""), next);
      if (word && /^["']|:\/\//.test(word)) return inside(own, word);
      return cleanValue(own, part, put);
    },
  );
}

/** A whole line in one argument, such as `API_KEY=abc npx server`. A password can have spaces, too. */
const LINE = new RegExp(
  `^\\w+=(?:(?:"[^"]*"|'[^']*'|\\$\\{[^{}]+\\}|${PRINTED}|~?/[^\\s=]*)\\s|\\S*\\s+(?:\\w{2,}=|(?:npx|bunx|pnpx|uvx|pipx|npm|pnpm|yarn|bun|deno|node|python\\d?|uv|docker|podman)\\s))`,
);

/** One word of a command, with the word before it. */
function cleanWord(word: string, before: unknown, put: Placeholder) {
  const previous = typeof before === "string" ? before : "";
  // Only a shell sees more than one thing in it.
  if (/^(?:-\w*c|\/[ck]|-command)$/i.test(previous) || LINE.test(word))
    return cleanText("", word, put);
  // `--api-key`, `abc`
  const option = /^--?([\w.-]{2,}|u)$|^([\w.-]{2,})[=:]$/.exec(previous)?.slice(1).find(Boolean);
  // `Authorization: Bearer`, `abc`
  const isLogin = /(?:^|[\s:])(?:bearer|basic)$/i.test(previous);
  let name = (!word.startsWith("-") && (isLogin ? "Authorization" : option)) || "";
  // `--api-key=abc`, or `--env=API_KEY=abc`
  const settings = /-{0,2}([\w.-]+)=(?=[^=])/y;
  let start = 0;
  for (let i = 0; i < 3 && !isNamed(name); i++) {
    const [setting = "", own = ""] = settings.exec(word) ?? [];
    if (!setting) break;
    name = own;
    start += setting.length;
  }
  return word.slice(0, start) + cleanText(name, word.slice(start), put);
}

/** In these, Codex has the names of variables and not their values. */
const NAMES_ALONE = /^(?:env_vars|env_http_headers|bearer_token_env_var|.*_helper_env_vars)$/;

/** Any setting without its keys. `name` is the name that it has in the file. */
export function clean(name: string, value: unknown, put: Placeholder): unknown {
  const isName = NAMES_ALONE.test(name);
  if (Array.isArray(value))
    return value.map((item, i) =>
      typeof item === "string" && /^(?:args|command|env)$/.test(name)
        ? cleanWord(item, value[i - 1], put)
        : clean(name, item, put),
    );
  if (isTable(value)) {
    // A question of VS Code for a password can have the answer in it.
    const isPassword = value.password === true;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        clean(isName ? name : isPassword && key === "default" ? "password" : key, item, put),
      ]),
    );
  }
  if (typeof value === "string") {
    if (name === "env") return cleanWord(value, "", put);
    if (!isName) return cleanText(name === "command" || name === "args" ? "" : name, value, put);
    // Some put the key itself there.
    const isVariable =
      !hasRandomPart(value) && (/^[A-Z_][A-Z\d_]*$/.test(value) || WORDS.test(value));
    return isVariable ? value : cleanText("token", value, put);
  }
  // A number can be a password, too.
  return typeof value === "number" && isSecret(name, String(value))
    ? put(name, String(value))
    : value;
}

/**
 * A last look at what `clean` has made, word by word and without regard to where a word stands:
 * whether one of them has a random part that nothing explains.
 */
export function mayHoldKey(cleaned: unknown): boolean {
  const ADDRESS_PARTS = /^[a-z][a-z\d+.-]*:\/\/(?:([^/?#@]*)@)?([^/?#]*)(.*)$/i;
  const words = JSON.stringify(cleaned)
    .replace(/\\[nrt]/g, " ")
    .replace(/\\(.)/g, "$1")
    .replace(/\$\{[^{}]*\}|<\w+>/g, " ")
    .split(/[\s"'`]+/)
    .flatMap((word) => {
      const [address, login = "", host, rest] = ADDRESS_PARTS.exec(word) ?? [];
      // The host of an address is no key, and neither is a commit.
      if (address)
        return [login, ...decoded(rest).split(/[/=,;&?#:]+/)].filter(
          (part) => !(CODE_HOST.test(host) && /(?:^|@)[\da-f]{40}(?:\.|$)/.test(part)),
        );
      // name==1.0+abc is one word, and name=abc is two.
      return isKnown(word) ? [word] : word.split(/[=,;&|()<>{}[\]]+/);
    })
    .filter((word) => word !== ":");
  return words.some((word, i) => {
    const name = words[i - 1] ?? "";
    return !isKnown(word) && !isPublicName(name) && !/client[-_]?id:?$/i.test(name);
  });
}

const tomlKey = (name: string) => (/^[\w-]+$/.test(name) ? name : JSON.stringify(name));
function tomlValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(tomlValue).join(", ")}]`;
  if (isTable(value))
    return `{ ${Object.entries(value)
      .map(([key, item]) => `${tomlKey(key)} = ${tomlValue(item)}`)
      .join(", ")} }`;
  return typeof value === "string" ? JSON.stringify(value) : String(value);
}

/** A table of TOML with those inside it, each with its own head. */
export function toToml(path: string[], table: Record<string, unknown>): string {
  const lines = Object.entries(table)
    .filter(([, value]) => !isTable(value))
    .map(([key, value]) => `${tomlKey(key)} = ${tomlValue(value)}`);
  const inner = Object.entries(table).flatMap(([key, value]) =>
    isTable(value) ? [toToml([...path, key], value)] : [],
  );
  const own = lines.length || !inner.length ? [`[${path.map(tomlKey).join(".")}]`, ...lines] : [];
  return [own.join("\n"), ...inner].filter(Boolean).join("\n\n");
}

export const wordsOf = (server: Record<string, unknown>) => [
  ...textsIn([server.command].flat()),
  ...textsIn(server.args),
];
