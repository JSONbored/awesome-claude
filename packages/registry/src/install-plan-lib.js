/**
 * Install plans: the files an entry needs written for one harness, as data.
 *
 * A plan is a list of steps a client can carry out without interpreting the
 * entry: write a file, merge servers into a JSON config, or append a block to
 * a file the harness reads. The `heyclaude-mcp install` command in
 * packages/mcp is the client; it prints a plan and writes it only when asked.
 *
 * Only categories whose install is a file the harness loads have a plan.
 * Skills, hooks and statuslines ship scripts or several files and keep their
 * own install instructions.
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
  const parsed = parseMcpServers(entry.configSnippet);
  if (!parsed.length) return [];
  if (client === "claude-code") {
    // A project `.mcp.json` names the transport of a remote server.
    const servers = Object.fromEntries(
      parsed.map((server) => [
        server.name,
        server.transport === "stdio"
          ? {
              command: server.command,
              ...(server.args.length ? { args: server.args } : {}),
              ...(Object.keys(server.env).length ? { env: server.env } : {}),
            }
          : {
              type: server.transport,
              url: server.url,
              ...(Object.keys(server.headers).length
                ? { headers: server.headers }
                : {}),
            },
      ]),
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

const STEP_BUILDERS = {
  agents: agentSteps,
  commands: commandSteps,
  rules: ruleSteps,
  mcp: mcpSteps,
};

/** Categories that can have an install plan. */
export const INSTALL_PLAN_CATEGORIES = Object.keys(STEP_BUILDERS);

/**
 * The install plan of `entry` for `client`.
 *
 * `steps` is empty and `supported` false when the entry has no file this
 * harness loads; `reason` then says why. Paths are relative: `path` to the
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
  const build = STEP_BUILDERS[category];
  if (!build)
    return unsupported(
      `Entries in ${category} install scripts or several files. Follow the steps on the entry page.`,
    );
  const steps = build(entry, client);
  if (!steps.length)
    return unsupported(
      `This entry has no file ${client} loads. Follow the steps on the entry page.`,
    );
  return {
    ...base,
    supported: true,
    steps,
    notes: [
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
    ],
  };
}

/** The clients for which `entry` has a plan, in display order. */
export function installPlanClients(entry) {
  return INSTALL_PLAN_CLIENTS.filter(
    (client) => buildInstallPlan(entry, client).supported,
  );
}
