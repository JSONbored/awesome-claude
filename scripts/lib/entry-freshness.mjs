// Pure logic behind scripts/check-entry-freshness.mjs: which outside resources
// a listed entry depends on, how to read the answer each one gives, and how to
// report the result. The CLI does the network calls; nothing here does.

const LINK_FIELDS = [
  "repoUrl",
  "documentationUrl",
  "websiteUrl",
  "packageUrl",
  "downloadUrl",
  "authorProfileUrl",
  "submittedByUrl",
];

const GITHUB_REPO =
  /^https:\/\/(?:www\.)?github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?(?=[/?#]|$)/i;
// A repository in a command: a clone, a script, a plugin marketplace or a skill.
const REPO_IN_COMMAND =
  /(?:(?<![\w.-])(?:www\.)?github\.com[/:]|raw\.githubusercontent\.com\/|(?:\b(?:skills|marketplace) add|--marketplace)\s+|\bgithub:)([\w-]+\/[\w.-]+?)(?=\.git\b|[^\w.-]|$)/g;
// A Homebrew tap, which is the repository `homebrew-<name>` of its owner, unless
// the command gives an address for it.
const TAP_IN_COMMAND =
  /\bbrew (?:install|tap)\s+(?:--cask\s+)?([\w-]+)\/(?:homebrew-)?([\w.-]+)(?![\w.-])(?!\s+https:)/g;

// npmjs.com refuses programs. Its registry answers them.
const NPM_PAGE =
  /^https:\/\/(?:www\.)?npmjs\.com\/package\/((?:@[\w.-]+\/)?[\w.-]+)\/?$/i;

const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const PYPI_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
const PLACEHOLDER = /[<>{}$\s]|YOUR[_-]|example\.(?:com|org|net)/i;
// A capitalized stand-in the reader replaces: a whole host label
// (`ACCOUNT.vendor.com`) or a whole path segment with an underscore
// (`/SERVER_NAME`). `/LICENSE` and `/README.md` are real paths and do not match.
const PLACEHOLDER_HOST_LABEL =
  /^https:\/\/(?:[^/?#]*\.)?[A-Z][A-Z0-9_]{2,}(?:\.|[/?#:]|$)/;
const PLACEHOLDER_PATH_SEGMENT = /\/[A-Z][A-Z0-9]*_[A-Z0-9_]+(?:[/?#]|$)/;

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".")
  )
    return true;
  const ipv4 = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/**
 * True for a public HTTPS URL with no credentials and no placeholder text. The
 * checker only ever requests URLs that pass this.
 */
export function isCheckableUrl(value) {
  const text = String(value ?? "").trim();
  if (
    !text ||
    PLACEHOLDER.test(text) ||
    PLACEHOLDER_HOST_LABEL.test(text) ||
    PLACEHOLDER_PATH_SEGMENT.test(text)
  )
    return false;
  let url;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !isPrivateHost(url.hostname)
  );
}

const COMMAND_FIELDS = [
  "installCommand",
  "copySnippet",
  "configSnippet",
  "prerequisites",
];

function reposIn(text) {
  return [
    ...Array.from(text.matchAll(REPO_IN_COMMAND), ([, repo]) => repo),
    ...Array.from(
      text.matchAll(TAP_IN_COMMAND),
      ([, owner, name]) => `${owner}/homebrew-${name}`,
    ),
    // A dot at the end belongs to the sentence.
  ].map((repo) => repo.replace(/\.$/, ""));
}

function linkTargets(entry) {
  const targets = LINK_FIELDS.filter((field) =>
    isCheckableUrl(entry[field]),
  ).map((field) => {
    const url = String(entry[field]).trim();
    const name = NPM_PAGE.exec(url)?.[1];
    return name
      ? { kind: "npm", field, name, version: "" }
      : { kind: "link", field, url };
  });
  for (const field of COMMAND_FIELDS)
    for (const repo of reposIn([entry[field] ?? ""].flat().join("\n")))
      if (isCheckableUrl(`https://github.com/${repo}`))
        targets.push({
          kind: "link",
          field,
          url: `https://github.com/${repo}`,
        });
  for (const value of Array.isArray(entry.retrievalSources)
    ? entry.retrievalSources
    : []) {
    if (
      isCheckableUrl(value) &&
      /\/(?:mcp|server-card|server)\.json$/i.test(value)
    )
      targets.push({
        kind: "link",
        field: "retrievalSources",
        url: value.trim(),
      });
  }
  return targets;
}

// Runner flags that take a value, so the next argument is not the package.
const VALUE_FLAGS = {
  npx: new Set(["-c", "--call", "--registry", "--cache", "--userconfig"]),
  uvx: new Set([
    "-p",
    "--python",
    "--with",
    "--with-editable",
    "--with-requirements",
    "--index",
    "--index-url",
    "--default-index",
    "--extra-index-url",
    "--python-preference",
    "--refresh-package",
    "--constraints",
    "--overrides",
  ]),
};
const PACKAGE_FLAGS = {
  npx: new Set(["-p", "--package"]),
  uvx: new Set(["--from"]),
};

// The package a runner command names: the value of its package flag, or the
// first argument that is neither a flag nor a flag's value.
function runnerPackage(runner, args) {
  for (let index = 0; index < args.length; index += 1) {
    const arg = String(args[index]);
    if (PACKAGE_FLAGS[runner].has(arg)) return String(args[index + 1] ?? "");
    if (VALUE_FLAGS[runner].has(arg)) {
      index += 1;
      continue;
    }
    if (!arg.startsWith("-")) return arg;
  }
  return "";
}

function packageTarget(command, args, field) {
  const runner = String(command ?? "").trim();
  if (!Object.hasOwn(PACKAGE_FLAGS, runner)) return null;
  const spec = runnerPackage(runner, args);
  if (!spec || /[:/\\]/.test(spec.replace(/^@[^/]+\//, ""))) return null;
  if (runner === "npx") {
    const at = spec.lastIndexOf("@");
    const name = at > 0 ? spec.slice(0, at) : spec;
    const version = at > 0 ? spec.slice(at + 1) : "";
    if (!NPM_NAME.test(name)) return null;
    return { kind: "npm", field, name, version: exactVersion(version) };
  }
  if (runner === "uvx") {
    const [name, version = ""] = spec.split(/==|@/);
    const bare = name.replace(/\[.*\]$/, "");
    if (!PYPI_NAME.test(bare)) return null;
    return { kind: "pypi", field, name: bare, version: exactVersion(version) };
  }
  return null;
}

// Only an exact version can be checked against a registry; a tag or range
// (`latest`, `^1`) is treated as unpinned.
function exactVersion(value) {
  return /^\d+(?:\.\d+)*(?:[-+.][0-9A-Za-z.-]+)?$/.test(value) ? value : "";
}

function configServers(entry) {
  try {
    const parsed = JSON.parse(String(entry.configSnippet ?? ""));
    const servers = parsed?.mcpServers;
    return servers && typeof servers === "object" && !Array.isArray(servers)
      ? Object.values(servers).filter(
          (server) => server && typeof server === "object",
        )
      : [];
  } catch {
    return [];
  }
}

function commandTokens(command) {
  const tokens = String(command ?? "")
    .trim()
    .split(/\s+/);
  const runner = tokens.findIndex(
    (token) => token === "npx" || token === "uvx",
  );
  return runner < 0 ? null : [tokens[runner], tokens.slice(runner + 1)];
}

function packageTargets(entry) {
  const targets = [];
  for (const server of configServers(entry)) {
    if (Array.isArray(server.args))
      targets.push(packageTarget(server.command, server.args, "configSnippet"));
  }
  const tokens = commandTokens(entry.installCommand);
  if (tokens)
    targets.push(packageTarget(tokens[0], tokens[1], "installCommand"));
  return targets.filter(Boolean);
}

function endpointTargets(entry) {
  if (entry.category !== "mcp") return [];
  return configServers(entry)
    .filter((server) => isCheckableUrl(server.url))
    .map((server) => ({
      kind: "endpoint",
      field: "configSnippet",
      url: String(server.url).trim(),
    }));
}

// Entries whose repository is the listed thing itself. An agent or a guide can
// link one that it only talks about.
const OWN_REPO = new Set(["mcp", "plugins", "skills", "tools"]);

/** The front page of an entry's project, where it says that it has ended. */
function readmeTargets(entry) {
  const repo = GITHUB_REPO.exec(entry.repoUrl ?? "")?.[1];
  if (!repo || !OWN_REPO.has(entry.category) || saysSoItself(entry)) return [];
  const url = `https://raw.githubusercontent.com/${repo}/HEAD/README.md`;
  return isCheckableUrl(url) ? [{ kind: "readme", field: "repoUrl", url }] : [];
}

/** Whether an entry already tells its readers about the end of a project. */
function saysSoItself(entry) {
  const text = [entry.description, entry.safetyNotes, entry.body]
    .join("\n")
    .replace(/\s+/g, " ");
  // "Not archived" and a deprecated option say nothing about it.
  return /\bhas deprecated\b|\bno longer recommends\b|\blonger maintains\b|\b(?:repo(?:sitory)?|package|server|project)\b[^.]{0,60}\b(?:is|as|has been|and) (?:deprecated|archived)\b|\barchived (?:the|this) repository\b|\bno longer maintained\b|\bwithout support\b/i.test(
    text,
  );
}

const THING =
  "(?:repo(?:sitory)?|project|server|package|library|tool|plugin|skill|framework|mcp|sdk|cli)";
const ENDED =
  "(?:(?:is|was|been|being) (?:now |officially |being )*(?:deprecated|archived|unmaintained|discontinued|superseded|retired|no longer (?:actively |being )?(?:maintained|supported|developed|updated))|(?:is |has )?mov(?:ed|ing) to)\\b";
const NOTICE = new RegExp(
  [
    `\\b(?:this|the|our)\\b[^.\\n]{0,70}\\b${THING}\\b[^.\\n]{0,60}\\b${ENDED}`,
    "^\\W*(?:status: )?(?:deprecated|archived|unmaintained|no longer maintained)\\b(?!\\s*:)",
    "\\bdeprecation notice:",
    "\\bno longer the supported way\\b",
    "\\bno longer recommended for new development\\b",
  ].join("|"),
  "i",
);
const NO_NOTICE =
  /\bnot\b[^.]{0,20}\bdeprecated|\bstill maintained\b|\bfork of the archived\b/i;

/** The first line at the top of a README that says a project has ended or moved. */
export function endNotice(readme) {
  return (
    String(readme ?? "")
      .split("\n")
      .slice(0, 60)
      // "## Archived" stands over a list of other things.
      .filter((line) => !/^#{2,}\s*archived\b/i.test(line))
      .map((line) =>
        line
          .slice(0, 2000)
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/<[^<>]*>/g, " ")
          .replace(/[*_`>#]+/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .find((line) => NOTICE.test(line) && !NO_NOTICE.test(line))
  );
}

/** What the front page of a project says about its end. Some have no README. */
export function classifyReadme({ status, text } = {}) {
  if (status === 404) return { state: "ok", detail: "" };
  if (status !== 200)
    return { state: "unknown", detail: `HTTP ${status ?? "error"}` };
  const notice = endNotice(text);
  return notice
    ? { state: "ended", detail: notice.slice(0, 200) }
    : { state: "ok", detail: "" };
}

const targetKey = (target) =>
  target.kind === "npm" || target.kind === "pypi"
    ? `${target.kind}:${target.name}@${target.version}`
    : `${target.kind}:${target.url}`;

/**
 * Everything outside the repository that an entry depends on: its links, the
 * package its install runs and the remote MCP endpoints in its config.
 */
export function entryTargets(entry) {
  const seen = new Set();
  return [
    ...linkTargets(entry),
    ...packageTargets(entry),
    ...endpointTargets(entry),
    ...readmeTargets(entry),
  ].filter((target) => {
    const key = targetKey(target);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The URL to request for a target. */
export function targetUrl(target) {
  if (target.kind === "npm")
    return `https://registry.npmjs.org/${target.name.replace("/", "%2F")}`;
  if (target.kind === "pypi")
    return `https://pypi.org/pypi/${encodeURIComponent(target.name)}/json`;
  return target.url;
}

const GONE = new Set([404, 410]);

/** True when an answer says the thing is gone, not merely unreachable. */
export function saysGone({ status, errorCode } = {}) {
  return errorCode === "ENOTFOUND" || GONE.has(status);
}

/**
 * The request that asks a remote MCP endpoint whether it is there: the
 * protocol's own first message. Many servers route only POST, so a plain GET
 * gets a 404 from an endpoint that works.
 */
export const ENDPOINT_PROBE = Object.freeze({
  method: "POST",
  headers: Object.freeze({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  }),
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "heyclaude-entry-freshness", version: "1" },
    },
  }),
});

/**
 * The repository that a GitHub link ends at, if it has another owner by now.
 * GitHub forwards the old address only until somebody takes the name. What that
 * person puts there is what a command of ours would then install.
 */
function newOwner(from, to) {
  const before = GITHUB_REPO.exec(from ?? "")?.[1];
  const after = GITHUB_REPO.exec(to ?? "")?.[1];
  const owner = (repo) => repo.split("/", 1)[0].toLowerCase();
  return before && after && owner(before) !== owner(after) ? after : "";
}

/**
 * Read one HTTP answer. `broken` is reserved for answers that mean the thing
 * is gone (404, 410, a host that no longer resolves). Blocks, rate limits,
 * timeouts and server errors are `unknown`: they say nothing about the entry.
 * An endpoint that answers anything else below 500 is there: it replied,
 * asked for sign-in or refused the method.
 */
export function classifyResponse(target, { status, errorCode, url } = {}) {
  const moved = status === 200 && newOwner(target.url, url);
  if (moved)
    return {
      state: "broken",
      detail: `moved to ${moved}, and the old owner's name can go to somebody else`,
    };
  if (errorCode === "ENOTFOUND")
    return { state: "broken", detail: "host does not resolve" };
  if (!status) return { state: "unknown", detail: errorCode || "no response" };
  if (GONE.has(status)) return { state: "broken", detail: `HTTP ${status}` };
  if (status >= 200 && status < 400) return { state: "ok", detail: "" };
  if (target.kind === "endpoint" && status < 500 && status !== 429)
    return { state: "ok", detail: "" };
  return { state: "unknown", detail: `HTTP ${status}` };
}

// Pins that stay on purpose, each with the latest version that we have looked at.
// The next release brings it back into the report.
const KEPT_PINS = new Map([
  // The last version with an MCP server.
  ["npm:bb-browser@0.11.6", "0.14.2"],
]);

/**
 * Read a package registry record: is the pinned version published, and is it
 * still the latest one?
 */
export function classifyPackage(target, record) {
  const versions =
    target.kind === "npm"
      ? Object.keys(record?.versions ?? {})
      : Object.keys(record?.releases ?? {});
  const latest =
    target.kind === "npm"
      ? String(record?.["dist-tags"]?.latest ?? "")
      : String(record?.info?.version ?? "");
  if (!versions.length)
    return { state: "unknown", detail: "registry record has no versions" };
  if (!target.version) return { state: "ok", detail: "", latest };
  if (!versions.includes(target.version))
    return {
      state: "broken",
      detail: `version ${target.version} is not published`,
      latest,
    };
  const kept =
    KEPT_PINS.get(targetKey(target)) === latest &&
    !record.versions?.[target.version]?.deprecated;
  if (latest && latest !== target.version && !kept)
    return { state: "outdated", detail: `latest is ${latest}`, latest };
  return { state: "ok", detail: "", latest };
}

const describe = (target) =>
  target.kind === "npm" || target.kind === "pypi"
    ? `${target.kind} ${target.name}${target.version ? `@${target.version}` : ""}`
    : target.url;

/**
 * Group checked targets by entry.
 *
 * @param {Array<{category: string, slug: string, target: object, state: string, detail: string}>} results
 */
export function summarizeFreshness(results) {
  const counts = { ok: 0, broken: 0, ended: 0, outdated: 0, unknown: 0 };
  const rows = { broken: [], ended: [], outdated: [], unknown: [] };
  const entries = new Set();
  for (const result of results) {
    entries.add(`${result.category}/${result.slug}`);
    counts[result.state] += 1;
    if (result.state === "ok") continue;
    rows[result.state].push({
      entry: `${result.category}/${result.slug}`,
      field: result.target.field,
      what: describe(result.target),
      detail: result.detail,
    });
  }
  // One account that is gone can stand behind hundreds of entries, so it must
  // not push the others out of a report that shows a limited number of rows.
  const isProfile = ({ field }) =>
    Number(field === "authorProfileUrl" || field === "submittedByUrl");
  for (const list of Object.values(rows))
    list.sort(
      (a, b) =>
        isProfile(a) - isProfile(b) ||
        a.entry.localeCompare(b.entry) ||
        a.what.localeCompare(b.what),
    );
  return { entries: entries.size, checked: results.length, counts, ...rows };
}

/**
 * A run where a large share of resources look broken says more about the
 * machine that ran it (no DNS, a blocking proxy) than about the entries.
 */
export function isImplausible(summary) {
  return summary.checked >= 20 && summary.counts.broken / summary.checked > 0.2;
}

const cell = (value) => String(value).replaceAll("|", "\\|");

function table(rows, limit) {
  const lines = [
    "| Entry | Field | Resource | Finding |",
    "| --- | --- | --- | --- |",
    ...rows
      .slice(0, limit)
      .map(
        (row) =>
          `| \`${cell(row.entry)}\` | ${cell(row.field)} | ${cell(row.what)} | ${cell(row.detail)} |`,
      ),
  ];
  if (rows.length > limit)
    lines.push("", `…and ${rows.length - limit} more in the JSON report.`);
  return lines;
}

export const FRESHNESS_ISSUE_TITLE = "Entry freshness report";

/** Markdown for the job summary and the tracking issue. */
export function renderFreshnessReport(summary, { date, limit = 150 } = {}) {
  const { counts } = summary;
  const lines = [
    `Checked ${summary.checked} resources across ${summary.entries} entries${date ? ` on ${date}` : ""}.`,
    "",
    `- Broken: ${counts.broken}`,
    `- The project says that it has ended or moved: ${counts.ended}`,
    `- Pinned to an older version: ${counts.outdated}`,
    `- Could not be checked: ${counts.unknown}`,
    `- Fine: ${counts.ok}`,
  ];
  if (summary.broken.length)
    lines.push(
      "",
      "## Broken",
      "",
      "The link returns 404 or 410, the host no longer resolves, the repository has moved to another owner, or the pinned package version is not published.",
      "",
      ...table(summary.broken, limit),
    );
  if (summary.ended.length)
    lines.push(
      "",
      "## The project says that it has ended or moved",
      "",
      "Its README has a notice at the top, and the entry says nothing about it. Point the entry to the successor, or say in its description that the project is no longer maintained.",
      "",
      // As code, so that a name in it notifies nobody.
      ...table(
        summary.ended.map((row) => ({ ...row, detail: `\`${row.detail}\`` })),
        limit,
      ),
    );
  if (summary.outdated.length)
    lines.push(
      "",
      "## Pinned to an older version",
      "",
      "The pinned version exists but a newer one is published. Review the release before changing the pin.",
      "",
      ...table(summary.outdated, limit),
    );
  return `${lines.join("\n")}\n`;
}
