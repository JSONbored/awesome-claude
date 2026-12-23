/**
 * Pure helpers for the `install.plan` tool.
 *
 * The site's `/api/registry/entries/:category/:slug/install` endpoint returns
 * an install plan: the files one entry needs written for one client. This
 * module turns that plan into the answer an agent needs to carry it out: the
 * files it touches, the secrets the user has to supply, and whether the client
 * has to be restarted before the entry loads.
 *
 * The tool itself writes nothing; the `heyclaude-mcp install` command is the
 * client that applies a plan.
 */
import {
  INSTALL_CLIENTS,
  isInstallPlan,
  planRunsCode,
  resolveStepTarget,
} from "./install-lib.js";
import { isFilledByProgram } from "./mcp-harness-variants-lib.js";
import { packageName } from "./package-metadata.js";

export { INSTALL_CLIENTS };

// Headers that carry no credential.
const PLAIN_HEADERS = new Set(["accept", "content-type", "user-agent"]);

/**
 * How each client picks up a file written by a plan. `restartRequired` is
 * false only where the client reloads the file while it is running.
 */
const CLIENT_ACTIVATION = {
  "claude-code": {
    restartRequired: true,
    activation: "Start a new Claude Code session in the project.",
    mcpActivation:
      "Claude Code asks you to approve a project MCP server the first time it loads.",
  },
  codex: {
    restartRequired: true,
    activation: "Restart Codex so it reads the changed configuration.",
  },
  cursor: {
    restartRequired: false,
    activation: "Cursor reloads the file on its own.",
    mcpActivation:
      "Enable the server under Settings, MCP if it is listed as off.",
  },
  windsurf: {
    restartRequired: true,
    activation: "Restart Devin Desktop so it loads the new file.",
  },
  gemini: {
    restartRequired: true,
    activation: "Restart Gemini CLI so it reads the changed settings.",
  },
};

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : null;
}

// A value the user has to replace: a variable expansion, or a placeholder such
// as YOUR_API_KEY, <token> or username:password@host.
const PLACEHOLDER =
  /\$\{|\byour|your[_ -]|<[^>]+>|\{[a-z-]+\}|xxx|changeme|replace[_ -]?me|placeholder|\.\.\.|username:password@|\bexample\.(?:com|org|net)\b|\bpath\/to\/|^path_to_|^(?:username|password)$|connection-string/i;
// A name that holds a credential whatever its sample value is.
const CREDENTIAL_NAME =
  /(?:key|token|secret|password|passwd|credential|authorization)$/i;

const userSupplied = (name, value) =>
  CREDENTIAL_NAME.test(name) || PLACEHOLDER.test(String(value ?? ""));

// ${NAME} in Claude Code and Gemini CLI, ${env:NAME} in Cursor.
const VARIABLE = /\$\{(?:env:)?([A-Za-z_]\w*)(?::-[^}]*)?\}/g;

function secretsFromServers(servers) {
  const secrets = [];
  for (const [server, config] of Object.entries(plainObject(servers) || {})) {
    // A setting that names a variable needs that variable, whatever it is
    // called itself. Any other example stands in the file.
    const add = (kind, name, value) => {
      const variables = [...String(value ?? "").matchAll(VARIABLE)];
      for (const [, variable] of variables)
        secrets.push({ server, name: variable, kind: "env" });
      if (!variables.length && userSupplied(name, value))
        secrets.push({
          server,
          name: name || String(value),
          kind: value === "" ? "option" : kind,
        });
    };
    const settings = plainObject(config) || {};
    const env = plainObject(settings.env) || {};
    for (const [name, value] of Object.entries(env))
      add("setting", name, value);
    for (const [name, value] of Object.entries(
      plainObject(settings.headers) || {},
    ))
      if (!PLAIN_HEADERS.has(name.toLowerCase())) add("header", name, value);
    const args = Array.isArray(settings.args) ? settings.args.map(String) : [];
    for (const value of [
      settings.url,
      settings.httpUrl,
      settings.command,
      ...args.filter((_, index) => !isFilledByProgram(args, index, env)),
    ])
      if (value) add("setting", "", value);
  }
  return secrets;
}

const TOML_PAIR = /"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"/g;

function tomlInlinePairs(body) {
  return [...String(body).matchAll(TOML_PAIR)].map((match) => [
    match[1],
    match[2],
  ]);
}

function tomlStringArray(body) {
  try {
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * The environment variables and headers a Codex `config.toml` block names.
 * Reads the forms mcp-harness-variants-lib.js emits: `env_vars`, a
 * `[mcp_servers.<name>.env]` table, `bearer_token_env_var`, `http_headers`
 * and `env_http_headers`.
 */
function secretsFromToml(content) {
  const secrets = [];
  let server = "";
  let inEnvTable = false;
  for (const raw of String(content || "").split("\n")) {
    const line = raw.trim();
    const header = line.match(
      /^\[mcp_servers\.(?:"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_-]+))(\.env)?\]$/,
    );
    if (header) {
      server = header[1] ?? header[2];
      inEnvTable = Boolean(header[3]);
      continue;
    }
    if (line.startsWith("[")) {
      server = "";
      inEnvTable = false;
      continue;
    }
    if (!server || !line) continue;
    if (inEnvTable) {
      const key = line.match(
        /^(?:"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_-]+))\s*=\s*"((?:[^"\\]|\\.)*)"/,
      );
      const name = key?.[1] ?? key?.[2];
      if (name && userSupplied(name, key[3]))
        secrets.push({ server, name, kind: key[3] ? "setting" : "option" });
      continue;
    }
    const assignment = line.match(/^([a-z_]+)\s*=\s*(.*)$/);
    if (!assignment) continue;
    const [, name, value] = assignment;
    if (name === "env_vars") {
      for (const variable of tomlStringArray(value))
        secrets.push({ server, name: variable, kind: "env" });
    } else if (name === "bearer_token_env_var") {
      const variable = tomlStringArray(`[${value}]`)[0];
      if (variable) secrets.push({ server, name: variable, kind: "env" });
    } else if (name === "http_headers") {
      for (const [headerName, headerValue] of tomlInlinePairs(value))
        if (userSupplied(headerName, headerValue))
          secrets.push({ server, name: headerName, kind: "header" });
    } else if (["command", "url", "args"].includes(name)) {
      // A variable that is left in here is one that the program itself fills in,
      // and env_vars or the table of settings names it.
      for (const item of tomlStringArray(
        name === "args" ? value : `[${value}]`,
      ))
        if (userSupplied("", item) && !item.includes("${"))
          secrets.push({ server, name: item, kind: "setting" });
    } else if (name === "env_http_headers") {
      for (const [, variable] of tomlInlinePairs(value))
        secrets.push({ server, name: variable, kind: "env" });
    }
  }
  return secrets.filter(
    (secret) =>
      secret.kind !== "header" || !PLAIN_HEADERS.has(secret.name.toLowerCase()),
  );
}

/**
 * What the steps of a plan expect from the user: variables that a config names
 * (kind `env`), and settings and headers with an example or a credential (kind
 * `setting` and `header`), which stand in the file and have to be edited there.
 * A key that is empty there (kind `option`) is one that the server may need.
 * A fixed setting such as `NODE_ENV=production` is not listed.
 */
export function requiredSecretsFromSteps(steps) {
  const seen = new Set();
  const secrets = [];
  for (const step of Array.isArray(steps) ? steps : []) {
    const found =
      step?.action === "merge-json" && step.key === "mcpServers"
        ? secretsFromServers(step.value)
        : step?.action === "append" && String(step.path || "").endsWith(".toml")
          ? secretsFromToml(step.content)
          : [];
    for (const secret of found) {
      const key = `${secret.server}\n${secret.kind}\n${secret.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      secrets.push(secret);
    }
  }
  return secrets;
}

/** The files a plan writes, one per step, without their content. */
export function filesFromSteps(steps) {
  return (Array.isArray(steps) ? steps : []).map((step) => ({
    action: String(step?.action || ""),
    path: String(step?.path || ""),
    ...(step?.globalPath ? { globalPath: String(step.globalPath) } : {}),
  }));
}

/**
 * Whether `value` is the plan the install endpoint returns for this entry and
 * client. A plan for another entry or client, or one that names a file outside
 * the folders clients load from, is refused rather than relayed.
 */
export function isPlanFor(value, key, client) {
  return isOwnPlan(value, key, client) && planPathsAllowed(value);
}

/**
 * Whether every step names a file a client loads from, by the same check the
 * `heyclaude-mcp install` command applies before it writes.
 */
export function planPathsAllowed(plan) {
  return (Array.isArray(plan?.steps) ? plan.steps : []).every(
    (step) =>
      !resolveStepTarget(step, { global: false, dir: "/project" }).error &&
      (!step?.globalPath ||
        !resolveStepTarget(step, { global: true, home: "/home" }).error),
  );
}

function isOwnPlan(value, key, client) {
  return (
    isInstallPlan(value) &&
    value.entry === key.replace(":", "/") &&
    value.client === client
  );
}

/**
 * The `install.plan` answer for one plan.
 *
 * @param {{ plan: Record<string, any>, key: string }} input
 */
export function buildEntryInstallPlanResponse({ plan, key }) {
  const client = String(plan.client);
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const supported = plan.supported === true && steps.length > 0;
  const base = {
    ok: true,
    key,
    title: String(plan.title || ""),
    client,
    canonicalUrl: String(plan.url || ""),
    supported,
    supportedClients: INSTALL_CLIENTS,
  };
  if (!supported) {
    return {
      ...base,
      reason: String(
        plan.reason ||
          `This entry has no file ${client} loads. Follow the steps on the entry page.`,
      ),
      ...(plan.installCommand
        ? { installCommand: String(plan.installCommand) }
        : {}),
      steps: [],
      files: [],
      requiredSecrets: [],
      notes: Array.isArray(plan.notes) ? plan.notes : [],
    };
  }
  const activation = CLIENT_ACTIVATION[client];
  return {
    ...base,
    // Also derived from the steps, so a plan cannot understate what it does.
    ...(plan.runsCode === true || planRunsCode(plan) ? { runsCode: true } : {}),
    pathsRelativeTo:
      "path is relative to the project directory; globalPath, when present, is relative to the home directory.",
    files: filesFromSteps(steps),
    steps,
    requiredSecrets: requiredSecretsFromSteps(steps),
    secretsNote:
      "The user sets each name of kind env as an environment variable, where the app starts. Claude Code also takes it from env in ~/.claude/settings.json. The files hold only the name. A setting or header holds an example, which the user replaces in the file before the first start. An option is empty: the entry says whether the server needs it. Keep a key out of committed files.",
    restartRequired: activation.restartRequired,
    activation:
      activation.mcpActivation &&
      steps.some((step) => step?.key === "mcpServers")
        ? `${activation.activation} ${activation.mcpActivation}`
        : activation.activation,
    notes: Array.isArray(plan.notes) ? plan.notes : [],
    cli: [
      "npx",
      "-y",
      packageName,
      "install",
      key.replace(":", "/"),
      "--client",
      client,
      "--write",
    ],
    cliNote:
      "The cli command writes the same files. This tool only returns the plan.",
  };
}
