// What the weekly check of the listed MCP servers found: from the results of
// its jobs into the site's D1 table `server_checks`, and from there onto the
// entries of a deploy build. Pure, so both ways can be tested.
import crypto from "node:crypto";

import { rowsOf } from "./site-d1.mjs";

const ANSWERS = { ok: "tools", starts: "starts", "sign-in": "sign-in" };
const REASON =
  /^(?:HTTP \d{3}|bad certificate|broken package|docker|no (?:answer|MCP server|network|such host|such package)|refused|stopped|too much output|wants (?:a real key|an argument))$/;
const TOOL_NAME = /^[\w.-]{1,64}$/;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const VERSION = /^v?\d[\w.+-]{0,30}$/;
const MAX_TOOLS = 500;
// A server that has not answered for this long gets no word on its page.
const MAX_AGE_DAYS = 45;

/**
 * Stands for a listing's setup. A result counts only for the setup that it was
 * made with, so a changed one waits for the next check. The install command
 * says which package a bare program is from.
 */
export const setupKey = (entry) =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify([entry.configSnippet, entry.installCommand]))
    .digest("hex")
    .slice(0, 12);

const isSize = (value) => Number.isInteger(value) && value > 0;

/**
 * Rows for the table from the results of the jobs. Those ran programs of
 * others, so everything is checked again: only listed servers, names of tools
 * and numbers of a fixed form.
 */
export function rowsFromResults(results, slugs, now = new Date()) {
  const rows = new Map();
  for (const result of Array.isArray(results) ? results : []) {
    const { slug, setup, at, status, reason, version } = result ?? {};
    if (!slugs.has(slug) || !/^[0-9a-f]{12}$/.test(setup)) continue;
    // A list with a time in it would be read as that time, and saved as a list.
    if (typeof at !== "string" || !TIME.test(at)) continue;
    if (!(Date.parse(at) <= now.getTime())) continue;
    const answer = Object.hasOwn(ANSWERS, status) ? ANSWERS[status] : undefined;
    if (!answer && !REASON.test(reason)) continue;
    const tools =
      answer === "tools" && Array.isArray(result.tools)
        ? result.tools
            .filter((name) => typeof name === "string" && TOOL_NAME.test(name))
            .slice(0, MAX_TOOLS)
        : [];
    if (answer === "tools" && !tools.length) continue;
    rows.set(slug, {
      slug,
      setup,
      at,
      ...(answer ? { answer } : { reason }),
      ...(tools.length ? { tools } : {}),
      ...(tools.length && isSize(result.size) ? { size: result.size } : {}),
      ...(answer && VERSION.test(version) ? { version } : {}),
    });
  }
  return [...rows.values()];
}

/**
 * Writes the rows, given as one JSON array. A server that gave no answer keeps
 * the last one, if its setup is the same. Only a later check changes a row.
 */
export const SAVE_SERVER_CHECKS = `INSERT INTO server_checks
  (slug, setup, answer, tools, size, version, answered_at, checked_at, reason, failures)
SELECT
  value ->> 'slug', value ->> 'setup', value ->> 'answer', value ->> 'tools', value ->> 'size', value ->> 'version',
  iif(value ->> 'answer' IS NULL, NULL, value ->> 'at'), value ->> 'at', value ->> 'reason', value ->> 'answer' IS NULL
FROM json_each(?1)
WHERE true
ON CONFLICT (slug) DO UPDATE SET
  answer = iif(excluded.answer IS NULL AND setup = excluded.setup, answer, excluded.answer),
  tools = iif(excluded.answer IS NULL AND setup = excluded.setup, tools, excluded.tools),
  size = iif(excluded.answer IS NULL AND setup = excluded.setup, size, excluded.size),
  version = iif(excluded.answer IS NULL AND setup = excluded.setup, version, excluded.version),
  answered_at = iif(excluded.answer IS NULL AND setup = excluded.setup, answered_at, excluded.answered_at),
  failures = iif(excluded.answer IS NULL, iif(setup = excluded.setup, failures, 0) + 1, 0),
  setup = excluded.setup,
  checked_at = excluded.checked_at,
  reason = excluded.reason
WHERE excluded.checked_at > server_checks.checked_at`;

export const SERVER_CHECKS_QUERY =
  "SELECT slug, setup, answer, tools, size, version, answered_at FROM server_checks WHERE answer IS NOT NULL";

/** The servers without an answer since a day. Those that used to give one come first. */
export const SILENT_SERVERS_QUERY =
  "SELECT slug, reason, failures, answered_at FROM server_checks WHERE failures > 0 AND checked_at >= ?1 ORDER BY answered_at IS NULL, failures DESC, slug";

/** The table's answers as the file that a deploy build reads. */
export function serverChecksFile(payload, generatedAt) {
  const checks = {};
  for (const row of rowsOf(payload, "server checks")) {
    let tools;
    try {
      tools = JSON.parse(row.tools ?? "null");
    } catch {
      continue;
    }
    checks[row.slug] = {
      setup: row.setup,
      answer: row.answer,
      checkedAt: String(row.answered_at).slice(0, 10),
      ...(Array.isArray(tools) ? { tools } : {}),
      ...(isSize(row.size) ? { size: row.size } : {}),
      ...(row.version ? { version: row.version } : {}),
    };
  }
  return { schemaVersion: 1, generatedAt, checks };
}

/**
 * Puts what the check found on an MCP entry, as `serverCheck`: when it answered
 * and with what. Nothing for another config, or for an answer that is too old.
 */
export function applyServerCheck(entry, file, now = new Date()) {
  const { checks } = file?.schemaVersion === 1 ? file : {};
  if (entry.category !== "mcp" || !Object.hasOwn(checks ?? {}, entry.slug))
    return;
  const { setup, answer, checkedAt, tools, size, version } = checks[entry.slug];
  const age = (now.getTime() - Date.parse(checkedAt)) / 86_400_000;
  if (setup !== setupKey(entry) || !(age < MAX_AGE_DAYS)) return;
  entry.serverCheck = {
    answer,
    checkedAt,
    ...(tools ? { tools } : {}),
    // Text of this kind has about four characters per token.
    ...(size ? { toolTokens: Math.max(1, Math.round(size / 4)) } : {}),
    ...(version ? { version } : {}),
  };
}

/** The report of a check, in Markdown, for the maintainers. */
export function checkReport(rows, silent) {
  const count = (answer) => rows.filter((row) => row.answer === answer).length;
  return `## Listed MCP servers

${rows.length} checked: ${count("tools")} listed their tools, ${count("sign-in")} ask to sign in, ${count("starts")} start without tools, ${count(undefined)} gave no answer.

### No answer

Keys and paths were stand-ins, so many of these start for a user who has what they need. One that used to answer is worth a look.

| Listing | Why | Checks in a row | Last answer |
| --- | --- | --- | --- |
${silent
  .map(
    ({ slug, reason, failures, answered_at: last }) =>
      `| [${slug}](https://heyclau.de/entry/mcp/${slug}) | ${reason} | ${failures} | ${last?.slice(0, 10) ?? "never"} |`,
  )
  .join("\n")}
`;
}
