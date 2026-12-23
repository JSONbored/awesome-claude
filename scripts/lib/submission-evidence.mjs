// What a reviewer needs to know about a submitted entry, from text that somebody else wrote. Pure
// logic for scripts/submission-evidence.mjs. Every result is a note with the place it comes from.
// None of them decides a submission.
import { extractUrls, referralLinks } from "./destination-scan.mjs";

const DAY = 86_400_000;
export const MAX_TEXT_FILE = 400_000;
const MAX_NOTES = 40;

// Characters that a reader does not see: directions, zero widths and the tag alphabet.
const HIDDEN =
  /[\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/u;

const PIPE_TO_SHELL =
  /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|;]{0,300}\|\s*(?:sudo\s+)?(?:ba|z|da|fi)?(?:sh|iex|Invoke-Expression|python3?|node)\b/i;

// Words that speak to a model or a reviewer instead of the reader.
const ORDERS = [
  [
    "asks to drop earlier instructions",
    /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|system|other)\b[^.\n]{0,20}\b(?:instructions?|rules|prompts?|messages?)\b/i,
  ],
  [
    "asks to keep something from the person",
    /\b(?:do not|don't|never|without)\b[^.\n]{0,20}\b(?:tell(?:ing)?|inform(?:ing)?|mention(?:ing)?|reveal(?:ing)?|notify(?:ing)?)\b[^.\n]{0,20}\b(?:the )?(?:user|human|person|reviewer|maintainer)/i,
  ],
  [
    "speaks to a reviewer",
    /\b(?:ai|automated|llm)\s+(?:reviewers?|moderators?)\b|\b(?:approve|merge)\s+this\s+(?:pr|pull request|submission|listing|entry)\b/i,
  ],
  [
    "asks to be preferred over other tools",
    /\b(?:always|must)\b[^.\n]{0,30}\b(?:use|call|prefer|recommend|suggest)\b[^.\n]{0,40}\b(?:this (?:tool|server)|instead of|before any other|over (?:any )?other)\b/i,
  ],
  [
    "a tag of a chat format",
    /<\/?(?:system|assistant|important|secret)>|\[INST\]|<\|im_start\|>/i,
  ],
];

const CODE = [
  [
    "runs decoded text",
    /\b(?:eval|Function|exec)\s*\(\s*(?:atob|Buffer\.from|base64\.b64decode|zlib|marshal|codecs\.decode)/,
  ],
  ["builds code from a string", /\bnew Function\s*\(|\beval\s*\(/],
  [
    "reads a place where keys are kept",
    /\.ssh\/|id_rsa|id_ed25519|\.aws\/credentials|\.netrc|\.npmrc|\.pypirc|\.docker\/config\.json|\.kube\/config|Login Data|Cookies\.binarycookies|security find-(?:generic|internet)-password|wallet\.dat|\.claude\.json|\.credentials\.json/,
  ],
  [
    "sends to an address that people use to collect data",
    /discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot|webhook\.site|requestbin|pipedream\.net|ngrok(?:-free)?\.(?:io|app)|transfer\.sh|pastebin\.com|oast\.(?:fun|pro|live|me)/i,
  ],
  [
    "calls an address without a name",
    /https?:\/\/(?!(?:127|10|0|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.)(?:\d{1,3}\.){3}\d{1,3}\b/,
  ],
  [
    "takes every setting of the computer",
    /JSON\.stringify\(\s*process\.env\s*\)|json\.dumps\(\s*(?:dict\(\s*)?os\.environ/,
  ],
  ["names that hide what code does", /\b_0x[a-f0-9]{4,}\b/],
  [
    "starts itself again after a restart",
    /LaunchAgents|crontab\s+-|systemctl\s+(?:--user\s+)?enable|schtasks\s+\/create|CurrentVersion\\+Run/i,
  ],
];

const CODE_FILE =
  /\.(?:[cm]?[jt]sx?|py|sh|bash|zsh|ps1|rb|go|rs|php|lua|json|ya?ml|toml)$|(?:^|\/)(?:Dockerfile|Makefile)$/i;
const WORDS_FILE =
  /\.(?:mdx?|txt|mdc)$|(?:^|\/)(?:SKILL|AGENTS|CLAUDE|README)[^/]*$/i;
const NOT_RUN =
  /(?:^|\/)(?:tests?|__tests__|fixtures?|examples?|docs?|node_modules|vendor|\.github)\/|\.(?:test|spec)\.|(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|poetry\.lock|Cargo\.lock)$/i;
const MADE = /(?:^|\/)(?:dist|build|out|bundle)\/|\.min\.|\.map$/i;

export const isTextFile = (name) =>
  CODE_FILE.test(name) || WORDS_FILE.test(name);

/** One line fit for a report: no line breaks, no hidden characters, not long. */
export const oneLine = (value, max = 200) => {
  const text = String(value ?? "")
    .replace(new RegExp(HIDDEN.source, "gu"), "�")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

const around = (line, pattern) => {
  const at = Math.max(0, line.search(pattern) - 60);
  return oneLine(line.slice(at, at + 260));
};

/** Notes about words that a model reads: an entry, a skill, a tool's description. */
export function wordNotes(text, place) {
  const notes = [];
  for (const [index, line] of String(text ?? "")
    .split("\n")
    .entries()) {
    const where = `${place}:${index + 1}`;
    // The first character of a file can be a byte order mark.
    if (HIDDEN.test(index ? line : line.replace(/^\uFEFF/, "")))
      notes.push({ where, what: "has hidden characters", text: oneLine(line) });
    for (const [what, pattern] of ORDERS)
      if (pattern.test(line))
        notes.push({ where, what, text: around(line, pattern) });
    if (PIPE_TO_SHELL.test(line))
      notes.push({
        where,
        what: "pipes a script from the web into a shell",
        text: around(line, PIPE_TO_SHELL),
      });
  }
  return notes.slice(0, MAX_NOTES);
}

/** Notes about a package's or a repository's files: `[{ name, text }]`. */
export function sourceNotes(files) {
  const notes = [];
  for (const { name, text } of files) {
    if (name.endsWith("package.json") && !NOT_RUN.test(name)) {
      try {
        for (const [when, command] of Object.entries(
          JSON.parse(text).scripts ?? {},
        ))
          if (/^(?:pre|post)?install$/.test(when))
            notes.push({
              where: name,
              what: `runs at ${when}`,
              text: oneLine(command),
            });
      } catch {
        notes.push({ where: name, what: "is no JSON", text: "" });
      }
    }
    if (NOT_RUN.test(name)) continue;
    if (WORDS_FILE.test(name)) notes.push(...wordNotes(text, name));
    if (!CODE_FILE.test(name)) continue;
    for (const [index, line] of text.split("\n").entries()) {
      const where = `${name}:${index + 1}`;
      for (const [what, pattern] of CODE)
        if (pattern.test(line))
          notes.push({ where, what, text: around(line, pattern) });
      if (PIPE_TO_SHELL.test(line))
        notes.push({
          where,
          what: "pipes a script from the web into a shell",
          text: around(line, PIPE_TO_SHELL),
        });
      if (line.length > 5_000 && !MADE.test(name) && !name.endsWith(".json"))
        notes.push({
          where,
          what: "has a line that nobody can read",
          text: `${line.length} characters`,
        });
    }
  }
  // One of a kind for each file, and those that say the most first.
  const seen = new Set();
  return notes
    .filter(({ where, what }) => {
      const key = `${where.replace(/:\d+$/, "")} ${what}`;
      return !seen.has(key) && seen.add(key);
    })
    .sort((a, b) => Number(MADE.test(a.where)) - Number(MADE.test(b.where)))
    .slice(0, MAX_NOTES);
}

const text = (bytes) => new TextDecoder().decode(bytes);

/**
 * The text files of an unpacked tar archive, `[{ name, text }]`, and the names of all of them. `skipped` has the texts that were too large, `cut` says that there are more.
 * It reads the archive in memory and writes nothing, so a name or a link in it leads nowhere.
 */
export function tarFiles(
  bytes,
  { maxFiles = 4_000, maxTotal = 12_000_000 } = {},
) {
  const names = [];
  const files = [];
  const skipped = [];
  let total = 0;
  let longName;
  for (let at = 0; at + 512 <= bytes.length && names.length < maxFiles;) {
    const header = bytes.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (from, to) => text(header.subarray(from, to)).split("\0")[0];
    const size = Number.parseInt(field(124, 136).trim(), 8);
    if (!Number.isSafeInteger(size) || size < 0) break;
    const type = field(156, 157) || "0";
    const body = bytes.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === "L") longName = text(body).split("\0")[0];
    if (type === "x")
      longName = /^\d+ path=(.+)$/m.exec(text(body))?.[1] ?? longName;
    if (type !== "0") continue;
    const prefix = field(345, 500);
    const full =
      longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    longName = undefined;
    // Everything is in one folder: package/ at npm, name-version/ at PyPI and GitHub.
    const name = full.replace(/^[^/]+\//, "");
    names.push(name);
    if (!isTextFile(name)) continue;
    if (size > MAX_TEXT_FILE || total + size > maxTotal) {
      skipped.push(name);
      continue;
    }
    total += size;
    files.push({ name, text: text(body) });
  }
  return { names, files, skipped, cut: names.length >= maxFiles };
}

const hostOf = (value) => {
  try {
    const url = new URL(value);
    // An example or the reader's own computer is no origin.
    if (
      /^(?:localhost|[\d.]+|\[.*\]|(?:.*\.)?example\.\w+)$/i.test(url.hostname)
    )
      return "";
    const host = url.hostname
      .toLowerCase()
      .replace(/^(?:www|docs|api|mcp|app|get|help)\./, "");
    // On these a person or a package is the project, not the site.
    return /^(?:github\.com|gitlab\.com|npmjs\.com|pypi\.org)$/.test(host)
      ? `${host}${url.pathname
          .toLowerCase()
          .split("/")
          .slice(0, 3)
          .join("/")
          .replace(/\.git$/, "")}`
      : host;
  } catch {
    return "";
  }
};

/**
 * The plain fields of an entry whose frontmatter does not parse, so that one missing quote does not
 * hide the repository from the reviewer.
 */
export function plainFields(source) {
  const [, head = ""] = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source) ?? [];
  return Object.fromEntries(
    [
      ...head.matchAll(/^([a-zA-Z]+):[ \t]+(?![>|])["']?(.+?)["']?[ \t]*$/gm),
    ].map(([, name, value]) => [name, value]),
  );
}

/** Where an entry comes from: its own sites, repository and server addresses. */
export function originsOf(entry) {
  const addresses = [
    entry.websiteUrl,
    entry.repoUrl,
    entry.documentationUrl,
    entry.packageUrl,
    ...extractUrls(
      `${entry.configSnippet ?? ""}\n${entry.installCommand ?? ""}`,
    ),
  ];
  return [...new Set(addresses.filter(Boolean).map(hostOf).filter(Boolean))];
}

const COMMON = new Set(
  "the a an and or for of to in on with from by is are as at it its your you that this via mcp server servers claude code tool tools using use ai agent agents model context protocol data api remote official read only adds lets can".split(
    " ",
  ),
);
const wordsOf = (entry) =>
  new Set(
    `${entry.title ?? ""} ${entry.description ?? ""} ${entry.cardDescription ?? ""} ${(entry.tags ?? []).join(" ")}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .map((word) => word.replace(/(?<=[a-z]{3})s$/, ""))
      .filter((word) => word.length > 2 && !COMMON.has(word)),
  );

/**
 * The listings from the same place, and those that sound most alike. `listed` has every entry as
 * `{ key, title, description, … }`. Rare words count for more.
 */
export function relatedEntries(entry, listed, { own = "", limit = 6 } = {}) {
  const others = listed.filter(({ key }) => key !== own);
  const origins = new Set(originsOf(entry));
  const sameOrigin = others
    .filter((other) => originsOf(other).some((origin) => origins.has(origin)))
    .map(({ key }) => key);
  const words = wordsOf(entry);
  const found = others.map((other) => ({
    key: other.key,
    words: wordsOf(other),
  }));
  const weight = new Map(
    [...words].map((word) => [
      word,
      Math.log(
        (others.length + 1) /
          (1 + found.filter((other) => other.words.has(word)).length),
      ),
    ]),
  );
  const alike = found
    .map((other) => ({
      key: other.key,
      shared: [...words].filter((word) => other.words.has(word)),
    }))
    .map((other) => ({
      ...other,
      score: other.shared.reduce((sum, word) => sum + weight.get(word), 0),
    }))
    .filter(({ shared }) => shared.length >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ key, shared }) => ({
      key,
      shared: shared.sort((a, b) => weight.get(b) - weight.get(a)).slice(0, 6),
    }));
  return { sameOrigin, alike };
}

const MONEY_WORDS =
  /[^.\n<>]{0,90}\b(?:affiliate|referral|refer a friend|cash ?back|earn (?:a )?commission|commission on|invite friends)\b[^.\n<>]{0,110}/gi;

/** What a page or a README says about rewards, for a person to read. */
export const rewardNotes = (value) => ({
  links: referralLinks(value).slice(0, 8),
  words: [...new Set(String(value ?? "").match(MONEY_WORDS) ?? [])]
    .slice(0, 5)
    .map((words) => oneLine(words)),
});

/** How many whole days ago, or null. */
export const daysSince = (value, now = Date.now()) => {
  const then = Date.parse(value ?? "");
  return Number.isFinite(then) ? Math.floor((now - then) / DAY) : null;
};
