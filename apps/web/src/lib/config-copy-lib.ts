// Takes the keys out of a server's settings, so that somebody can show them to others.

import {
  isKeyName,
  isPlainValue,
  isRandom,
  judgeOrHide,
  keysInWords,
  LOCAL_HOST,
} from "../../../../integrations/plugin/skills/check-setup/scripts/keys.mjs";
import { shellWords } from "../../../../integrations/plugin/skills/check-setup/scripts/runs.mjs";
import {
  isTable,
  textsIn,
} from "../../../../integrations/plugin/skills/check-setup/scripts/values.mjs";

/** What stands in place of a key, such as `${API_KEY}`. */
export type Placeholder = (name: string) => string;

const variableName = (name: string) =>
  name
    .replace(/([a-z\d])([A-Z])/g, "$1_$2")
    .toUpperCase()
    .replace(/[^A-Z\d]+/g, "_")
    .replace(/^_+|_+$/g, "") || "SECRET";

const decoded = (text: string) => new URLSearchParams(`v=${text}`).get("v") ?? "";
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const ADDRESS = /^([a-z][a-z\d+.-]{0,30}:\/\/)([^\s/?#]*@)?([^\s/?#]*)([^?#]*)(.*)$/is;
// The password of a database can have a # or a ? of its own.
const DATABASE = /^((?!https?:)[a-z][a-z\d+.-]{0,30}:\/\/)([^\s/]*@)([^\s/?#]*)([^?#]*)(.*)$/is;

/** Whether the value of a setting has to go. One that may be a password goes, too. */
function isSecret(name: string, text: string) {
  const value = text.trim();
  const verdict = judgeOrHide(name, value);
  if (verdict === "key") return true;
  if (verdict !== "hide" || !value) return false;
  if (/^\d{4,}$/.test(value)) return /pass|pwd|pin$/i.test(name);
  // SORT_KEY can be "name", and AUTH can be "disabled".
  return !isPlainValue(value) && (isKeyName(name) || !/^[a-z][a-z_ -]*$/i.test(value));
}

/** An address without the login, the keys in its query and the random parts of its path. */
function cleanAddress(text: string, put: Placeholder) {
  const [, scheme, login = "", host = "", path = "", rest = ""] =
    DATABASE.exec(text) ?? ADDRESS.exec(text) ?? [];
  if (!scheme) return text;
  const at = login.indexOf(":");
  const user = at < 0 ? login.slice(0, -1) : login.slice(0, at);
  const password = at < 0 ? "" : login.slice(at + 1, -1);
  const isOpen = (value: string) => judgeOrHide("password", value) === "placeholder";
  const cleanUser = isRandom(user) || judgeOrHide("", user) === "key" ? put("USER") : user;
  const cleanPassword =
    password && !isOpen(password) && !/^\$\{[^}]+\}$/.test(password) ? put("PASSWORD") : password;
  const isLocal = LOCAL_HOST.test(host.replace(/:\d+$/, ""));
  return [
    scheme,
    login && `${cleanUser}${password && `:${cleanPassword}`}@`,
    host,
    isLocal
      ? path
      : path
          .split("/")
          .map((part) => (UUID.test(part) || part.split(/[-_]/).some(isRandom) ? put("KEY") : part))
          .join("/"),
    rest.replace(/([?&#])([^=&#?]*)=([^&#]*)/g, (all, sign: string, name: string, value: string) =>
      isSecret(decoded(name), decoded(value)) ? `${sign}${name}=${put(variableName(name))}` : all,
    ),
  ].join("");
}

/** A value without the key that it is, or that it has behind a word such as Bearer. */
function cleanValue(name: string, text: string, put: Placeholder) {
  const [, kind = "", rest = text] = /^(bearer|basic|token|apikey)\s+(\S.*)$/is.exec(text) ?? [];
  return isSecret(name, text) || (kind && isSecret("token", rest))
    ? `${kind && `${kind} `}${put(variableName(name))}`
    : text;
}

/** One word of a command. The word before it can be the option that it belongs to. */
function cleanWord(word: string, before: string, put: Placeholder): string {
  // Some write a line, or a block such as {"token":"abc"}, into one argument.
  const cleaned = cleanText("", word, put);
  if (cleaned !== word) return cleaned;
  // `--url=https://…?key=abc` and `--header=X-Key: abc`
  const [, name = "", rest = ""] = /^(-{0,2}[\w.-]+=)(.+)$/s.exec(word) ?? [];
  const inner = rest && cleanWord(rest, "", put);
  if (inner !== rest) return name + inner;
  const found = keysInWords([before, word]).slice(keysInWords([before]).length);
  return found.reduce((text, { where, value }) => {
    const setting = /^argument (?!\d+$)(.+)$/.exec(where)?.[1] ?? "";
    const without = cleanValue(setting, value, put);
    return without === value ? text : text.split(value).join(without);
  }, word);
}

/** The words of a line, which can be a whole command or a connection string. */
const cleanLine = (line: string, put: Placeholder) =>
  shellWords(line).reduce((text, word, i, words) => {
    const cleaned = cleanWord(word, words[i - 1] ?? "", put);
    return cleaned === word ? text : text.split(word).join(cleaned);
  }, line);

const cleanWords = (words: unknown[], put: Placeholder) =>
  words.map((word, i) => {
    const before = words[i - 1];
    return typeof word === "string"
      ? cleanWord(word, typeof before === "string" ? before : "", put)
      : clean("", word, put);
  });

/** A text without its keys: a value, an address, a block of JSON or a line of a command. */
function cleanText(name: string, text: string, put: Placeholder): string {
  if (/^\s*[{["]/.test(text)) {
    try {
      const block: unknown = JSON.parse(text);
      const cleaned = clean(name, block, put);
      return JSON.stringify(cleaned) === JSON.stringify(block) ? text : JSON.stringify(cleaned);
    } catch {
      // It only looks like JSON.
    }
  }
  if (ADDRESS.test(text)) return cleanAddress(text, put);
  const value = cleanValue(name, text, put);
  return value === text && /[\s;]/.test(text) ? cleanLine(text, put) : value;
}

/** Any setting without its keys. `name` is the name that it has in the file. */
export function clean(name: string, value: unknown, put: Placeholder): unknown {
  if (Array.isArray(value))
    return name === "args" || name === "command"
      ? cleanWords(value, put)
      : value.map((item) => clean(name, item, put));
  if (isTable(value)) {
    // A question of VS Code for a password can have the answer in it.
    const isPassword = value.password === true;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        clean(isPassword && key === "default" ? "password" : key, item, put),
      ]),
    );
  }
  if (typeof value === "string") return cleanText(name, value, put);
  // A number can be a password, too.
  return typeof value === "number" && isSecret(name, String(value))
    ? put(variableName(name))
    : value;
}

/** The values that are different in `cleaned`, each with what it is there. */
export function changes(raw: unknown, cleaned: unknown): [unknown, unknown][] {
  if (Array.isArray(raw) && Array.isArray(cleaned))
    return raw.flatMap((item, i) => changes(item, cleaned[i]));
  if (isTable(raw) && isTable(cleaned))
    return Object.keys(raw).flatMap((key) => changes(raw[key], cleaned[key]));
  return raw === cleaned ? [] : [[raw, cleaned]];
}

/** The settings with other values, all else as it was. */
export function replaced(value: unknown, by: ReadonlyMap<unknown, unknown>): unknown {
  if (Array.isArray(value)) return value.map((item) => replaced(item, by));
  if (isTable(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaced(item, by)]),
    );
  return by.has(value) ? by.get(value) : value;
}

export const wordsOf = (server: Record<string, unknown>) => [
  ...textsIn([server.command].flat()),
  ...textsIn(server.args),
];
