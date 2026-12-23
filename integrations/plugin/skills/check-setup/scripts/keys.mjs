// Tells whether a setting holds a key in plain text, and keeps keys out of the
// report.

import { PRINTED, shellWords } from "./runs.mjs";

// A setting holds a key when its name ends in one of these: API_TOKEN and
// PGPASSWORD, but not TOKEN_TYPE.
const KEY_NAME =
  /(?:(?:^|[-_.\s])(?:(?:api|access|private|secret)[-_]?key|pass|pat|cookie)|password|passwd|passphrase|pwd|secret|token|apikey|mnemonic|seed[-_ ]?phrase)(?:[-_.\s]?(?:\d+|prod|dev|test|staging|live|value|pem|base64|b64))?$/i;
// LICENSE_KEY holds a key and SORT_KEY does not, and AUTH can be "disabled". So
// these names count only with a value that looks random.
const MAYBE_KEY_NAME =
  /(?:^|[-_.\s])(?:key|auth|authorization|bearer|credentials?)$/i;
const LOOKS_RANDOM = /^(?=.*\d)(?=.*[a-z])[\w.:~+/=-]{16,}$/i;
// These are meant to be seen.
const PUBLIC_NAME = /publishable|public|(?:^|[-_.\s])anon(?:$|[-_.\s])/i;
// The forms that well-known services give their keys.
const KEY_VALUE = new RegExp(
  `(?:^|[\\s=:/"'@])(?:${[
    "gh[pousr]_\\w{20,}",
    "github_pat_\\w{20,}",
    "glpat-[\\w-]{16,}",
    "sk-(?=[\\w-]*\\d)[\\w-]{20,}",
    "[sr]k_(?:live|test)_\\w{10,}",
    "xox[abeoprs]-[\\w-]{10,}",
    "A[KS]IA[A-Z\\d]{16}",
    "AIza[\\w-]{30,}",
    "ya29\\.[\\w-]{20,}",
    "npm_\\w{30,}",
    "pypi-[\\w-]{30,}",
    "hf_\\w{20,}",
    "dop_v1_\\w{20,}",
    "lin_api_\\w{20,}",
    "ntn_\\w{20,}",
    "(?:tvly|pplx)-[\\w-]{16,}",
    "(?:gsk|figd|sbp|sb_secret|r8|whsec)_[\\w-]{16,}",
    "-----BEGIN [A-Z ]*PRIVATE KEY",
    "eyJ[\\w-]{10,}\\.[\\w-]{10,}",
  ].join("|")})`,
);

/** The keys of well-known services that stand in a text of any kind. */
export const keysInText = (text) =>
  [...text.matchAll(new RegExp(KEY_VALUE, "g"))].map(([key]) => key);

const NOT_FILLED_IN =
  /^(?:<[^>]+>|your[-_ ][^\s:=][^:=]*|(?:replace|change)[-_ ]?(?:me|this|with\b.*))$/i;
// Only in a setting for a key. Elsewhere, "my-bucket" and "xxx" can be real.
const KEY_NOT_FILLED_IN =
  /^(?:\[[^\]]+\]|(?:sk-|ghp_)?(?:\.{3,}|x{3,})|(?:my|insert|enter|add|paste)[-_ ]\S.*|.*[-_ ]here|todo|tbd|token|password|secret)$/i;
// "sk_live_your_key", "re_xxxx", "ptr_...", and the name of a setting.
const KEY_WITH_BLANK =
  /^(?:[\w-]{0,24}[-_.])?(?:\.{3,}|\u2026|x{3,}|your[-_ ]\S.*)$/i;
const SETTING_NAME =
  /^[A-Z][A-Z\d]*(?:_[A-Z\d]+)*_(?:KEY|TOKEN|SECRET|PASSWORD|PAT|JWT)$/;
/** What somebody calls a key in a vault, such as "github-token". */
export const NAME_OF_KEY =
  /^[a-z]+(?:[-_/][a-z]+)*[-_/](?:key|token|secret|password)$/;
const PLAIN_WORD =
  /^(?:true|false|yes|no|on|off|none|null|auto|default|oauth2?|basic|bearer|\d+)$/i;
const FILE_NAME =
  /^[\w .-]+\.(?:json|pem|key|p12|pfx|crt|cer|txt|ya?ml|toml|env|ini|conf|cfg)$/i;

const IS_ADDRESS = /^[a-z][\w+.-]*:\/\//i;
const UUID = /[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i;
/** A run of letters and digits that no word and no name looks like. */
export const isRandom = (part) =>
  /^(?=.*\d)(?=.*[a-z])[a-z\d]{12,}$/i.test(part) &&
  // Such as "microsoft365".
  !/^[A-Z]?[a-z]+\d{1,4}$/.test(part) &&
  (part.length > 15 ||
    /(?:\d.*){3}/.test(part) ||
    (/[a-z]/.test(part) && /[A-Z]/.test(part)));

/** A path as it stands in a setting or a command. */
export const IS_PATH = /^(?:~?[\\/]|\.{1,2}[\\/]|[A-Za-z]:[\\/])/;
/** A path, the name of a file, or a word such as "true" and "none". */
export const isPlainValue = (text) =>
  IS_PATH.test(text) || FILE_NAME.test(text) || PLAIN_WORD.test(text);
/** A host on this computer or in the user's own network. */
export const LOCAL_HOST =
  /^(?:[^.]+|.*\.(?:local|localhost|internal|lan|home)|\[.*\]|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\..*)$/;

/** Whether a text holds a variable, so that nobody can tell what it becomes. */
export const hasVariable = (text) =>
  /\$\{[^{}]+\}|\{env:[^{}]+\}|\$[A-Za-z_]\w*|%[A-Za-z_]\w*%/.test(text);

const IS_REFERENCE = new RegExp(
  `^(?:\\$(?:env:)?[A-Za-z_]\\w*|%[A-Za-z_]\\w*%|${PRINTED}|(?:op|env|file|vault|keychain):\\S+)$`,
);
/** A value that stands for the key: a variable, or a place in a vault. */
export const isReference = (text) =>
  /\$\{[^{}]+\}|\{env:[^{}]+\}/.test(text) || IS_REFERENCE.test(text);

/** The address in a text as a URL, or undefined. */
export function urlOf(text) {
  try {
    return IS_ADDRESS.test(text) ? new URL(text) : undefined;
  } catch {
    return undefined;
  }
}

const wordsOf = (name) => name.replace(/([a-z\d])([A-Z])/g, "$1_$2");

/**
 * What one setting holds: "key", "placeholder" or null, or "maybe" for a web
 * address with a random part.
 */
export function judge(name, value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const words = wordsOf(name);
  // ${API_KEY:-abc} takes abc when nobody sets API_KEY.
  const [, variable, fallback] = /\$\{(\w+):-([^{}]+)\}/.exec(text) ?? [];
  if (fallback) return judge(name, fallback) ?? judge(variable, fallback);
  if (!text || isReference(text) || PUBLIC_NAME.test(words)) return null;
  // "Bearer abc" holds a key, whatever its setting is called.
  const token = /^(?:bearer|basic|token|apikey)\s+(\S+)$/i.exec(text)?.[1];
  if (token) return judge("token", token);
  const named = KEY_NAME.test(words);
  const isBlank = [KEY_NOT_FILLED_IN, KEY_WITH_BLANK, SETTING_NAME].some(
    (form) => form.test(text),
  );
  if (NOT_FILLED_IN.test(text) || (named && isBlank)) return "placeholder";
  if (KEY_VALUE.test(text)) return "key";
  if (IS_ADDRESS.test(text)) return judgeAddress(name, text);
  if (isPlainValue(text)) return null;
  if (named) return text.length >= 8 ? "key" : null;
  return MAYBE_KEY_NAME.test(words) && LOOKS_RANDOM.test(text) ? "key" : null;
}

/** The parts of an address that can hold a key: its login and its query. */
const partsOf = (url) => [["password", url.password], ...url.searchParams];

/** A web or database address: its password, its query and its path. */
function judgeAddress(name, text) {
  const url = urlOf(text);
  if (!url || LOCAL_HOST.test(url.hostname)) return null;
  const verdicts = partsOf(url).map(([part, value]) =>
    // <password> stands there as %3Cpassword%3E.
    judge(part, decoded(value)) === "placeholder"
      ? "placeholder"
      : judge(part, value),
  );
  if (verdicts.includes("key")) return "key";
  // A login without a password can be the key itself. Sentry's is public.
  const isPublic = /sentry/i.test(`${name} ${url.hostname}`) && !url.password;
  if (isRandom(url.username) && !isPublic) return "key";
  if (judge("", url.username) === "key") return "key";
  if (verdicts.includes("placeholder")) return "placeholder";
  const random =
    UUID.test(url.pathname) || url.pathname.split(/[-_/]/).some(isRandom);
  return random ? "maybe" : null;
}

/** Whether a setting of this name holds a key, and does not only sound like it. */
export const isKeyName = (name) => KEY_NAME.test(wordsOf(name));
/** Whether a setting of this name is meant to be seen. */
export const isPublicName = (name) => PUBLIC_NAME.test(wordsOf(name));
const isSuspicious = (name) =>
  [KEY_NAME, MAYBE_KEY_NAME].some((names) => names.test(wordsOf(name)));

/** The setting that a word gives the next one to. */
function settingOf(word) {
  // --token, -api-key as Go programs have it, and TOKEN= with a space after it
  const option = /^--([\w.-]{2,})$/.exec(word)?.[1];
  const short = /^-([a-z-]{3,})$|^([\w.-]{2,})=$/.exec(word);
  const name = short?.[1] ?? short?.[2] ?? "";
  return option ?? (isSuspicious(name) ? name : undefined);
}

/**
 * `judge`, or "hide" for a value that is no finding but that the name of its
 * setting makes suspicious. The report leaves it out.
 */
export function judgeOrHide(name, value) {
  const suspicious =
    typeof value === "string" &&
    value.trim() &&
    !isReference(value) &&
    isSuspicious(name);
  return judge(name, value) ?? (suspicious ? "hide" : null);
}

const PRINTED_LINE = new RegExp(PRINTED, "g");

/** What the words of a command hold: `{ where, verdict, value }`. */
export function keysInWords(words) {
  return words.flatMap((word, i) => {
    const before = words[i - 1] ?? "";
    // A line for a shell: TOKEN=$(gh auth token) npx server
    if (/^-\w*c$/.test(before) && /\s/.test(word))
      return keysInWords(shellWords(word));
    const bare = (text) => text.replace(PRINTED_LINE, "$$()");
    // --token abc, then --token=abc, TOKEN=abc or "Authorization: Bearer abc"
    const option = settingOf(before);
    const [, name, rest] =
      /^-{0,2}([\w.-]{2,})(?:=|:(?!\/\/)\s*)(.*)$/s.exec(word) ?? [];
    // --env=TOKEN=abc
    const [, inside, value] = /^(\w{2,})=(.*)$/s.exec(rest ?? "") ?? [];
    const named = [
      ...(option && !word.startsWith("-") ? [[option, word]] : []),
      ...(name ? [[name, rest]] : []),
      ...(inside ? [[inside, value]] : []),
    ]
      .map(([setting, value]) => ({
        where: `argument ${setting}`,
        verdict: judgeOrHide(setting, bare(value)),
        value,
      }))
      .filter(({ verdict }) => verdict);
    const isFound = ({ verdict }) => verdict !== "hide";
    const found = named.find(isFound);
    if (found) return [found];
    // Some write a whole command line into one argument.
    const parts = /\s/.test(bare(word)) ? shellWords(word) : [];
    // What stands in $( ) is one, too. It can have the name of a key: --secret=my-token
    const printed = (word.match(PRINTED_LINE) ?? [])
      .flatMap((line) => keysInWords(shellWords(line.slice(2, -1))))
      .filter(({ value }) => !NAME_OF_KEY.test(value));
    const inner =
      parts.length > 1 || (parts.length && parts[0] !== word)
        ? keysInWords(parts)
        : printed;
    const verdict = inner.some(isFound) ? null : judge("", bare(word));
    const where = i ? `argument ${i}` : "the command";
    return [
      ...named,
      ...inner,
      ...(verdict ? [{ where, verdict, value: word }] : []),
    ];
  });
}

/** Every key and placeholder in a server's settings, as `keysInWords`. */
export function keysOf(server, words, address) {
  const judged = (settings, title = "") =>
    Object.entries(settings ?? {})
      .map(([name, value]) => ({
        where: title + name,
        verdict: judgeOrHide(name, value),
        value,
      }))
      .filter(({ verdict }) => verdict);
  return [
    ...judged(server.env),
    ...judged(server.headers, "header "),
    ...judged(server.http_headers, "header "),
    // Such as a client secret. A description can start with "your", too.
    ...[server, server.oauth, server.auth]
      .flatMap((settings) => judged(settings))
      .filter(({ verdict }) => verdict !== "placeholder" && verdict !== "maybe")
      .filter(({ value }) => value !== address && !words.includes(value)),
    ...keysInWords(words),
    { where: "the web address", verdict: judge("", address), value: address },
  ].filter(({ verdict }) => verdict);
}

/** The parts of a setting's value that must not show up anywhere. */
export function secretParts(value) {
  const url = urlOf(value);
  // "Bearer abc" and abc
  if (!url) return [value, value.replace(/^\w+\s+/, "")];
  return [...partsOf(url), ["", url.username]]
    .filter(([name, part]) => judge(name, part) === "key" || isRandom(part))
    .flatMap(([, part]) => [part, decoded(part)]);
}

function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A text without line breaks, which cannot pass itself off as more lines. */
export const oneLine = (text) =>
  text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ");

/**
 * A text that can be shown. With `secrets`, it comes from a command or an
 * address: then no part of them is left in it, and nothing that looks like one.
 * Without, it is a name that the user chose.
 */
export function printable(text, secrets) {
  const line = oneLine(text);
  const shown = line.toLowerCase();
  const hidden = secrets?.some((one) => {
    const secret = one.toLowerCase();
    if (secret.length < 4) return false;
    // A password can be a plain word, such as "postgres", that names contain.
    return (
      shown === secret ||
      (shown.length > 3 && secret.includes(shown)) ||
      (secret.length > 7 && /\d/.test(secret) && shown.includes(secret))
    );
  });
  if (hidden) return "(hidden)";
  const runs = secrets ? /[a-z\d+=~]{12,}/gi : /[a-z\d+=~]{16,}/gi;
  return line
    .replace(new RegExp(UUID, "gi"), "\u2026")
    .replace(runs, (part) =>
      isRandom(part) || part.length > 27 ? "\u2026" : part,
    );
}
