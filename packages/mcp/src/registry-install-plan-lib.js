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
import { INSTALL_CLIENTS, isInstallPlan } from "./install-lib.js";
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
    activation: "Restart Windsurf, or refresh the list in its MCP settings.",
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

function secretsFromServers(servers) {
  const secrets = [];
  for (const [server, config] of Object.entries(plainObject(servers) || {})) {
    for (const name of Object.keys(plainObject(config?.env) || {})) {
      secrets.push({ server, name, kind: "env" });
    }
    for (const name of Object.keys(plainObject(config?.headers) || {})) {
      if (PLAIN_HEADERS.has(name.toLowerCase())) continue;
      secrets.push({ server, name, kind: "header" });
    }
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
      const key = line.match(/^(?:"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_-]+))\s*=/);
      if (key) secrets.push({ server, name: key[1] ?? key[2], kind: "env" });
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
      for (const [headerName] of tomlInlinePairs(value))
        secrets.push({ server, name: headerName, kind: "header" });
    } else if (name === "env_http_headers") {
      for (const [, variable] of tomlInlinePairs(value))
        secrets.push({ server, name: variable, kind: "env" });
    }
  }
  return secrets.filter(
    (secret) =>
      secret.kind === "env" || !PLAIN_HEADERS.has(secret.name.toLowerCase()),
  );
}

/** The secrets the steps of a plan expect the user to fill in. */
export function requiredSecretsFromSteps(steps) {
  const seen = new Set();
  const secrets = [];
  for (const step of Array.isArray(steps) ? steps : []) {
    const found =
      step?.action === "merge-json"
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
 * client. A plan for another entry or client is refused rather than relayed.
 */
export function isPlanFor(value, key, client) {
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
      steps: [],
      files: [],
      requiredSecrets: [],
      notes: [],
    };
  }
  const activation = CLIENT_ACTIVATION[client];
  return {
    ...base,
    ...(plan.runsCode === true ? { runsCode: true } : {}),
    pathsRelativeTo:
      "path is relative to the project directory; globalPath, when present, is relative to the home directory.",
    files: filesFromSteps(steps),
    steps,
    requiredSecrets: requiredSecretsFromSteps(steps),
    secretsNote:
      "Each name is an environment variable or header the config sets. Replace a placeholder value with the user's own, and keep real values out of committed files.",
    restartRequired: activation.restartRequired,
    activation:
      activation.mcpActivation &&
      steps.some((step) => step?.action === "merge-json")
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
