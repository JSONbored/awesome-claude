/**
 * Evidence signals for a submitted entry: facts a reviewer asks about on
 * almost every vendor submission, read from the entry itself. They inform the
 * review; none of them decides it.
 */

const RUNNER =
  /(?:^|[\s"'`[,(])(npx|uvx)\s+((?:(?:-y|--yes|-q|--quiet|--)\s+)*)([^\s"'`,)]+)/g;
const NPM_SPEC = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:@(.+))?$/i;
const PYPI_SPEC = /^[a-z0-9][a-z0-9._-]*(?:\[[^\]]*\])?(?:(?:==|@)(.+))?$/i;
const EXACT_VERSION = /^\d+(?:\.\d+)*(?:[-+.][0-9a-z.-]+)?$/i;

// A JSON config spells the same call as `"command": "npx", "args": ["-y",
// "pkg"]`. Dropping the `args` key and the JSON punctuation leaves `npx -y pkg`.
const flatten = (text) =>
  String(text ?? "")
    .replace(/"args"\s*:/g, " ")
    .replace(/\[\s*(?=")|(?<=")\s*\]/g, " ")
    .replace(/["'`,]/g, " ");

// A copy snippet is a command or a config for some categories and a page of
// prose for others (an agent prompt, a rule). Only the first kind is an
// install.
const looksLikeInstall = (snippet) =>
  /^\s*(?:\{|(?:claude|npx|uvx|codex|gemini)\s)/.test(String(snippet ?? ""));

/**
 * The parts of an entry a reader copies to install it, joined.
 *
 * @param {Record<string, unknown>} [fields]
 */
export function installTextOf(fields = {}) {
  const copy =
    fields.copySnippet ?? fields.copy_snippet ?? fields.full_copyable_content;
  return [
    fields.installCommand ?? fields.install_command,
    fields.configSnippet ?? fields.config_snippet,
    looksLikeInstall(copy) ? copy : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Packages that `npx` or `uvx` would download fresh on every start, because
 * the install names no exact version (a bare name, `@latest`, a range).
 * A reader then runs whatever is published that day, not what was reviewed.
 *
 * @param {unknown} installText install command, snippets and config, joined
 * @returns {string[]} package names, in order, without duplicates
 */
export function unpinnedPackageRuns(installText) {
  const names = [];
  for (const match of flatten(installText).matchAll(RUNNER)) {
    const [, runner, , spec] = match;
    if (spec.startsWith("-") || /[:/\\]/.test(spec.replace(/^@[^/]+\//, "")))
      continue;
    const parsed = spec.match(runner === "npx" ? NPM_SPEC : PYPI_SPEC);
    if (!parsed) continue;
    const version = parsed[runner === "npx" ? 2 : 1] ?? "";
    if (EXACT_VERSION.test(version)) continue;
    const name = version
      ? spec.slice(0, spec.length - version.length).replace(/(?:==|@)$/, "")
      : spec;
    const bare = name.replace(/\[.*\]$/, "");
    if (!names.includes(bare)) names.push(bare);
  }
  return names;
}

function githubOwner(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.hostname.toLowerCase().replace(/^www\./, "") !== "github.com")
      return "";
    return (url.pathname.split("/").filter(Boolean)[0] ?? "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * True when the person submitting the entry owns the GitHub repository or
 * profile the entry points to, so they are listing their own project.
 *
 * @param {unknown} login the submitter's GitHub login
 * @param {unknown[]} urls the entry's repository, profile and source URLs
 */
export function isSelfSubmission(login, urls = []) {
  const submitter = String(login ?? "")
    .trim()
    .toLowerCase();
  if (!submitter) return false;
  return urls.some((url) => githubOwner(url) === submitter);
}
