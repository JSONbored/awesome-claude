/**
 * Install plans: the files an entry needs written for one harness, as data.
 *
 * A plan is a list of steps a client can carry out without interpreting the
 * entry: write a file, merge servers into a JSON config, or append a block to
 * a file the harness reads. The `heyclaude-mcp install` command in
 * packages/mcp is the client; it prints a plan and writes it only when asked.
 *
 * Categories whose install is a file the harness loads have a plan. Hooks
 * and statuslines have one for Claude Code when the entry is one script plus
 * its settings: the plan is then marked `runsCode`, and the client asks before
 * writing it, because Claude Code runs that script on its own. A skill has its
 * own install command, which its plan names in place of steps.
 *
 * File locations come from each harness's documentation; the per-harness
 * payloads come from harness-variants-lib.js, so the site's copy buttons and a
 * plan carry the same bytes.
 */

import {
  buildAgentHarnessVariants,
  buildMcpHarnessVariants,
  buildRuleHarnessVariants,
  parseMcpServers,
} from "./harness-variants-lib.js";
import {
  buildCommandFile,
  buildSubagentFile,
  commandFilePath,
  getCopyText,
} from "./presentation-lib.js";

export const INSTALL_PLAN_CLIENTS = [
  "claude-code",
  "codex",
  "cursor",
  "windsurf",
  "gemini",
];

const SAFE_SLUG = /^[a-z0-9][a-z0-9-]*$/;
// A file name taken from an entry is used as a path segment on the reader's
// disk, so it may only be a plain name.
const SAFE_FILE_PATH = /^\.claude\/commands\/[A-Za-z0-9][A-Za-z0-9:_-]*\.md$/;

const text = (value) => String(value ?? "").trim();
const withNewline = (value) => (value.endsWith("\n") ? value : `${value}\n`);
const list = (value) =>
  (Array.isArray(value) ? value : []).map(text).filter(Boolean);

function write(path, content, globalPath) {
  return {
    action: "write",
    path,
    ...(globalPath ? { globalPath } : {}),
    content: withNewline(content),
  };
}

function append(path, content, globalPath) {
  return {
    action: "append",
    path,
    ...(globalPath ? { globalPath } : {}),
    content: withNewline(content),
  };
}

function mergeServers(path, servers, globalPath) {
  return {
    action: "merge-json",
    path,
    ...(globalPath ? { globalPath } : {}),
    key: "mcpServers",
    value: servers,
  };
}

function agentSteps(entry, client) {
  const slug = text(entry.slug);
  if (client === "claude-code") {
    const file = buildSubagentFile(entry);
    return file
      ? [write(`.claude/agents/${slug}.md`, file, `.claude/agents/${slug}.md`)]
      : [];
  }
  if (client === "codex") {
    const file = buildAgentHarnessVariants(entry)?.codex?.fullCopy;
    return file
      ? [
          write(
            `.codex/agents/${slug}.toml`,
            file,
            `.codex/agents/${slug}.toml`,
          ),
        ]
      : [];
  }
  return [];
}

function commandSteps(entry, client) {
  if (client !== "claude-code") return [];
  const file = buildCommandFile(entry);
  const path = commandFilePath(entry);
  if (!file || !SAFE_FILE_PATH.test(path)) return [];
  return [write(path, file, path)];
}

function ruleSteps(entry, client) {
  const slug = text(entry.slug);
  const variants = buildRuleHarnessVariants(entry);
  if (client === "claude-code") {
    const rule = text(getCopyText({ ...entry, category: "rules" }));
    return rule
      ? [write(`.claude/rules/${slug}.md`, rule, `.claude/rules/${slug}.md`)]
      : [];
  }
  const file = text(variants?.[client]?.fullCopy);
  if (!file) return [];
  if (client === "cursor") return [write(`.cursor/rules/${slug}.mdc`, file)];
  if (client === "windsurf") return [write(`.devin/rules/${slug}.md`, file)];
  if (client === "codex")
    return [append("AGENTS.md", file, ".codex/AGENTS.md")];
  return [];
}

function serversFromJson(snippet) {
  try {
    const servers = JSON.parse(snippet)?.mcpServers;
    return servers && typeof servers === "object" && !Array.isArray(servers)
      ? servers
      : null;
  } catch {
    return null;
  }
}

function mcpSteps(entry, client) {
  if (entry.supportedPlatforms?.includes(client) === false) return [];
  const parsed = parseMcpServers(entry.configSnippet);
  if (!parsed.length) return [];
  if (client === "claude-code") {
    const own = serversFromJson(entry.configSnippet);
    // A project `.mcp.json` names the transport of a remote server.
    const servers = Object.fromEntries(
      parsed.map((server) => {
        // Such as `oauth` and `timeout`.
        const { type, url, command, args, env, headers, ...more } =
          own[server.name];
        return [
          server.name,
          server.transport === "stdio"
            ? {
                command: server.command,
                ...(server.args.length ? { args: server.args } : {}),
                ...(Object.keys(server.env).length ? { env: server.env } : {}),
                ...more,
              }
            : {
                type: server.transport,
                url: server.url,
                ...(Object.keys(server.headers).length
                  ? { headers: server.headers }
                  : {}),
                ...more,
              },
        ];
      }),
    );
    return [mergeServers(".mcp.json", servers)];
  }
  const variant = buildMcpHarnessVariants(entry)?.[client];
  const payload = text(variant?.fullCopy);
  if (!payload) return [];
  if (client === "codex")
    return [append(".codex/config.toml", payload, ".codex/config.toml")];
  const servers = serversFromJson(payload);
  if (!servers) return [];
  if (client === "cursor")
    return [mergeServers(".cursor/mcp.json", servers, ".cursor/mcp.json")];
  if (client === "gemini")
    return [
      mergeServers(".gemini/settings.json", servers, ".gemini/settings.json"),
    ];
  return [];
}

// The one script a hook or statusline entry registers, as a project path.
const SCRIPT_PATH =
  /\.claude\/(?:hooks|statuslines)\/[A-Za-z0-9][A-Za-z0-9_-]*\.(?:sh|bash|py|js|mjs|cjs|ts)\b/g;

function parseSettings(snippet) {
  try {
    const settings = JSON.parse(text(snippet));
    return settings && typeof settings === "object" && !Array.isArray(settings)
      ? settings
      : null;
  } catch {
    return null;
  }
}

const isObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Steps for an entry that is one script plus the settings that register it.
 * `folder` is where the script must live and `settingsStep` turns the parsed
 * settings into the step that registers it. An entry whose settings name no
 * script, several scripts, or a script outside `folder` has no plan.
 */
function scriptSteps(entry, client, folder, settingsStep) {
  if (client !== "claude-code") return [];
  const script = String(entry.scriptBody ?? "");
  const settings = parseSettings(entry.configSnippet);
  if (!script.trim() || !settings) return [];
  const paths = [...new Set(JSON.stringify(settings).match(SCRIPT_PATH) ?? [])];
  if (paths.length !== 1 || !paths[0].startsWith(`.claude/${folder}/`))
    return [];
  const register = settingsStep(settings);
  if (!register) return [];
  return [{ ...write(paths[0], script), executable: true }, register];
}

function hookSteps(entry, client) {
  return scriptSteps(entry, client, "hooks", (settings) => {
    const hooks = settings.hooks;
    if (!isObject(hooks) || !Object.keys(hooks).length) return null;
    if (
      !Object.values(hooks).every(
        (groups) => Array.isArray(groups) && groups.length,
      )
    )
      return null;
    return {
      action: "merge-hooks",
      path: ".claude/settings.json",
      value: hooks,
    };
  });
}

function statuslineSteps(entry, client) {
  return scriptSteps(entry, client, "statuslines", (settings) => {
    const statusLine = settings.statusLine;
    if (!isObject(statusLine) || !Object.keys(statusLine).length) return null;
    return {
      action: "merge-json",
      path: ".claude/settings.json",
      key: "statusLine",
      value: statusLine,
    };
  });
}

const STEP_BUILDERS = {
  agents: agentSteps,
  commands: commandSteps,
  rules: ruleSteps,
  mcp: mcpSteps,
  hooks: hookSteps,
  statuslines: statuslineSteps,
};

/** Whether a plan's steps install something the harness runs on its own. */
const runsCode = (steps) =>
  steps.some(
    (step) => step.executable === true || step.action === "merge-hooks",
  );

/** Categories that can have an install plan. */
export const INSTALL_PLAN_CATEGORIES = Object.keys(STEP_BUILDERS);

/**
 * The install plan of `entry` for `client`.
 *
 * `steps` is empty and `supported` false when the entry has no file this
 * harness loads; `reason` then says why, and a skill's plan has its
 * `installCommand`. Paths are relative: `path` to the
 * project directory and `globalPath`, when the harness has a per-user
 * location, to the home directory.
 */
export function buildInstallPlan(entry, client = "claude-code") {
  const category = text(entry?.category);
  const slug = text(entry?.slug);
  const base = {
    schemaVersion: 1,
    entry: `${category}/${slug}`,
    title: text(entry?.title),
    client,
    url: `https://heyclau.de/entry/${category}/${slug}`,
  };
  const unsupported = (reason) => ({
    ...base,
    supported: false,
    reason,
    steps: [],
    notes: [],
  });
  if (!SAFE_SLUG.test(category) || !SAFE_SLUG.test(slug))
    return unsupported("The entry has no usable category and slug.");
  if (!INSTALL_PLAN_CLIENTS.includes(client))
    return unsupported(
      `Unknown client. Use one of: ${INSTALL_PLAN_CLIENTS.join(", ")}.`,
    );
  const notes = [
    ...list(entry.prerequisites).map((note) => ({
      kind: "prerequisite",
      text: note,
    })),
    ...list(entry.safetyNotes).map((note) => ({
      kind: "safety",
      text: note,
    })),
    ...list(entry.privacyNotes).map((note) => ({
      kind: "privacy",
      text: note,
    })),
  ];
  // The caller drops a command that does not serve the client:
  // forInstallPlatform in @heyclaude/mcp/platforms.
  const kind = { skills: "skill", plugins: "plugin" }[category];
  const installCommand = kind ? text(entry.installCommand) : "";
  if (installCommand)
    return {
      ...unsupported(
        `This ${kind} installs with its own command: ${installCommand}`,
      ),
      installCommand,
      notes,
    };
  const build = STEP_BUILDERS[category];
  if (!build)
    return unsupported(
      category === "plugins"
        ? `This is a plugin for Claude Code. It does not install in ${client}.`
        : `This entry has no install for ${client} here. Follow the steps on the entry page.`,
    );
  const steps = build(entry, client);
  // The file of some apps is not in the same place on every system.
  const byHand =
    category === "mcp" && buildMcpHarnessVariants(entry)?.[client]?.note;
  if (!steps.length && byHand)
    return unsupported(
      `Add the server by hand. ${byHand} The entry page has the config for ${client}, and so has the connector's view "guidance".`,
    );
  if (!steps.length)
    return unsupported(
      `This entry has no file ${client} loads. Follow the steps on the entry page.`,
    );
  return {
    ...base,
    supported: true,
    ...(runsCode(steps) ? { runsCode: true } : {}),
    steps,
    notes,
  };
}

/** The clients for which `entry` has a plan, in display order. */
export function installPlanClients(entry) {
  return INSTALL_PLAN_CLIENTS.filter(
    (client) => buildInstallPlan(entry, client).supported,
  );
}

const CATEGORIES_OF_FILES = new Set([
  "agents",
  "commands",
  "rules",
  "hooks",
  "statuslines",
]);

/** Whether an entry is a file or more, which `heyclaude-mcp install` writes. */
export function installsByCommand(entry) {
  return (
    CATEGORIES_OF_FILES.has(entry?.category) &&
    buildInstallPlan(entry, "claude-code").supported
  );
}
