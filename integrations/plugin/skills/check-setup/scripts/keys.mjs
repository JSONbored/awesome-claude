// Tells whether a setting holds a key in plain text.

// The setting is a key when its name ends in one of these: API_TOKEN, but not
// TOKEN_TYPE.
const KEY_NAME =
  /(?:^|[-_.\s])(?:(?:api|access|private|secret)[-_]?key|auth|authorization|bearer|credentials?|pass(?:word|wd|phrase)?|pat|secret|token)(?:[-_.\s]?(?:\d+|prod|dev|test|staging|live))?$/i;
// LICENSE_KEY holds a key and SORT_KEY does not, so this name counts only with
// a value that looks random.
const MAYBE_KEY_NAME = /(?:^|[-_.\s])key$/i;
const LOOKS_RANDOM = /^(?=.*\d)(?=.*[a-z])[\w.~+/=-]{16,}$/i;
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
    "eyJ[\\w-]{10,}\\.[\\w-]{10,}",
  ].join("|")})`,
);

/** A value that names a variable or a password store instead of the key. */
export const REFERENCE =
  /\$\{[^}]+\}|\$[A-Za-z_]\w*|%\w+%|\{env:\w+\}|^op:\/\//;
export const IS_PATH = /^(?:[~.]{0,2}[\\/]|[A-Za-z]:[\\/])/;
export const LOCAL_HOST =
  /^(?:localhost$|.*\.(?:local|localhost|internal)$|\[::1\]$|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

const NOT_FILLED_IN =
  /^(?:Bearer\s+)?(?:<[^>]+>|your[-_ ]\S.*|(?:replace|change)[-_ ]?(?:me|this|with\b.*))$/i;
// Only in a setting for a key. Elsewhere, "my-bucket" and "xxx" can be real.
const KEY_NOT_FILLED_IN =
  /^(?:Bearer\s+)?(?:\[[^\]]+\]|(?:sk-|ghp_)?(?:\.{3,}|x{3,})|(?:my|insert|enter|add|paste)[-_ ]\S.*|.*[-_ ]here|todo|tbd|token|password|secret)$/i;
const PLAIN_WORD =
  /^(?:true|false|yes|no|on|off|none|null|auto|default|oauth2?|basic|bearer|\d+)$/i;

const wordsOf = (name) => name.replace(/([a-z\d])([A-Z])/g, "$1_$2");

/** What one setting holds: "key", "placeholder" or null. */
export function judge(name, value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || REFERENCE.test(text)) return null;
  const named = KEY_NAME.test(wordsOf(name));
  if (NOT_FILLED_IN.test(text) || (named && KEY_NOT_FILLED_IN.test(text)))
    return "placeholder";
  if (KEY_VALUE.test(text)) return "key";
  if (/^[a-z][\w+.-]*:\/\//i.test(text)) return judgeAddress(text);
  if (IS_PATH.test(text) || PLAIN_WORD.test(text)) return null;
  if (named) return text.length >= 8 ? "key" : null;
  return MAYBE_KEY_NAME.test(wordsOf(name)) && LOOKS_RANDOM.test(text)
    ? "key"
    : null;
}

/** A web or database address: its password, its query and its path. */
function judgeAddress(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (LOCAL_HOST.test(url.hostname)) return null;
  const parts = [["password", url.password], ...url.searchParams];
  const verdicts = parts.map(([name, value]) => judge(name, value));
  if (verdicts.includes("key")) return "key";
  if (verdicts.includes("placeholder")) return "placeholder";
  // Some services put the key into the path: /s/3f9c0a1b27de4c55/mcp
  return url.pathname
    .split(/[-_/]/)
    .some((part) => /^(?=.*\d)(?=.*[a-z])[a-z\d]{12,}$/i.test(part))
    ? "key"
    : null;
}

const pairs = (value) =>
  value && typeof value === "object" ? Object.entries(value) : [];

/** Every key and placeholder in a server's settings: `{ where, verdict }`. */
export function keysOf(server, args, address) {
  const settings = [
    ...pairs(server.env).map(([name, value]) => [name, name, value]),
    ...[...pairs(server.headers), ...pairs(server.http_headers)].map(
      ([name, value]) => [`header ${name}`, name, value],
    ),
    ...args.map((arg, i) => {
      // --token=abc, TOKEN=abc or "Authorization: Bearer abc"
      const [, name, value] =
        /^-{0,2}([\w.-]+)(?:=|:\s+)(.*)$/s.exec(arg) ?? [];
      if (name) return [`argument ${name}`, name, value];
      // --token abc
      const option = /^--?([\w-]+)$/.exec(args[i - 1] ?? "")?.[1];
      return option && !arg.startsWith("-")
        ? [`argument ${option}`, option, arg]
        : [`argument ${i + 1}`, "", arg];
    }),
    ["the web address", "", address],
  ];
  return settings
    .map(([where, name, value]) => ({ where, verdict: judge(name, value) }))
    .filter(({ verdict }) => verdict);
}
