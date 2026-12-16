/**
 * Per-harness install and config payloads, derived from an entry's Claude Code
 * config. Each format below is taken from the harness's own documentation:
 *
 * - Codex: `[mcp_servers.<name>]` in `~/.codex/config.toml`, and
 *   `codex mcp add`. https://learn.chatgpt.com/docs/extend/mcp
 * - Cursor: `mcpServers` in `.cursor/mcp.json`.
 *   https://docs.grok.com/build/agents-window/mcp
 * - Gemini CLI: `mcpServers` in `settings.json`, where `httpUrl` is streamable
 *   HTTP and `url` is SSE.
 *   https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md
 *
 * Claude Code expands `${VAR}` in a config. Cursor writes that `${env:VAR}`,
 * Gemini CLI reads it as is, and Codex has no expansion: it forwards variables
 * by name (`env_vars`, `env_http_headers`, `bearer_token_env_var`).
 *
 * Codex loads a custom agent from `.codex/agents/<name>.toml` with `name`,
 * `description` and `developer_instructions`.
 * https://learn.chatgpt.com/docs/agent-configuration/subagents
 *
 * A harness is left out whenever a server cannot be expressed in its format,
 * so a variant that is present is one the harness can load.
 */

import { buildSubagentFile, getCopyText } from "./presentation-lib.js";

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const stringRecord = (value) =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(([, item]) => typeof item === "string"),
      )
    : {};

/**
 * The servers in a Claude Code `mcpServers` config, normalized to
 * `{ name, transport, command, args, env, url, headers }`. Returns an empty
 * list when the snippet is not such a config or any server has no transport.
 */
export function parseMcpServers(snippet) {
  let config;
  try {
    config = JSON.parse(String(snippet ?? ""));
  } catch {
    return [];
  }
  const servers = isRecord(config) ? config.mcpServers : null;
  if (!isRecord(servers)) return [];
  const parsed = [];
  for (const [name, server] of Object.entries(servers)) {
    if (!isRecord(server)) return [];
    const type = String(server.type || "").toLowerCase();
    if (typeof server.url === "string" && server.url.trim()) {
      parsed.push({
        name,
        transport: type === "sse" ? "sse" : "http",
        url: server.url.trim(),
        headers: stringRecord(server.headers),
      });
    } else if (typeof server.command === "string" && server.command.trim()) {
      parsed.push({
        name,
        transport: "stdio",
        command: server.command.trim(),
        args: Array.isArray(server.args)
          ? server.args.filter((arg) => typeof arg === "string")
          : [],
        env: stringRecord(server.env),
      });
    } else {
      return [];
    }
  }
  return parsed;
}

const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;
const shellQuote = (value) =>
  SHELL_SAFE.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;

const TOML_BARE_KEY = /^[A-Za-z0-9_-]+$/;
const tomlKey = (value) =>
  TOML_BARE_KEY.test(value) ? value : JSON.stringify(value);
// JSON string escapes are valid TOML basic-string escapes.
const tomlString = (value) => JSON.stringify(value);
const tomlInlineTable = (record) =>
  `{ ${Object.entries(record)
    .map(([key, value]) => `${tomlString(key)} = ${tomlString(value)}`)
    .join(", ")} }`;

// `Authorization: Bearer ${TOKEN}` names the variable that holds the token.
function bearerTokenVariable(headers) {
  const entry = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === "authorization",
  );
  const match = entry?.[1].match(/^Bearer \$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/);
  return match ? { key: entry[0], variable: match[1] } : null;
}

const VARIABLE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const WHOLE_VARIABLE = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/;
const hasExpansion = (value) => String(value).includes("${");
// `${VAR:-default}` has no equivalent outside Claude Code.
const hasDefaultExpansion = (value) => /\$\{[^}]*:-/.test(String(value));

const serverStrings = (server) =>
  server.transport === "stdio"
    ? [server.command, ...server.args, ...Object.values(server.env)]
    : [server.url, ...Object.values(server.headers)];

// Codex can forward a variable by name but cannot expand one inside a value.
function codexCanExpress(server) {
  if (server.transport === "sse") return false;
  if (server.transport === "stdio") {
    return (
      ![server.command, ...server.args].some(hasExpansion) &&
      Object.entries(server.env).every(
        ([key, value]) =>
          !hasExpansion(value) || value.match(WHOLE_VARIABLE)?.[1] === key,
      )
    );
  }
  const bearer = bearerTokenVariable(server.headers);
  return (
    !hasExpansion(server.url) &&
    Object.entries(server.headers).every(
      ([key, value]) =>
        !hasExpansion(value) ||
        key === bearer?.key ||
        WHOLE_VARIABLE.test(value),
    )
  );
}

function codexToml(servers) {
  const blocks = [];
  for (const server of servers) {
    const table = `mcp_servers.${tomlKey(server.name)}`;
    const lines = [`[${table}]`];
    if (server.transport === "stdio") {
      lines.push(`command = ${tomlString(server.command)}`);
      if (server.args.length)
        lines.push(`args = [${server.args.map(tomlString).join(", ")}]`);
      const forwarded = Object.keys(server.env).filter((key) =>
        hasExpansion(server.env[key]),
      );
      if (forwarded.length)
        lines.push(`env_vars = [${forwarded.map(tomlString).join(", ")}]`);
      const fixed = Object.entries(server.env).filter(
        ([, value]) => !hasExpansion(value),
      );
      if (fixed.length) {
        lines.push("", `[${table}.env]`);
        for (const [key, value] of fixed)
          lines.push(`${tomlKey(key)} = ${tomlString(value)}`);
      }
    } else {
      lines.push(`url = ${tomlString(server.url)}`);
      const bearer = bearerTokenVariable(server.headers);
      if (bearer)
        lines.push(`bearer_token_env_var = ${tomlString(bearer.variable)}`);
      const rest = Object.entries(server.headers).filter(
        ([key]) => key !== bearer?.key,
      );
      const fixed = rest.filter(([, value]) => !hasExpansion(value));
      const fromEnv = rest
        .filter(([, value]) => hasExpansion(value))
        .map(([key, value]) => [key, value.match(WHOLE_VARIABLE)[1]]);
      if (fixed.length)
        lines.push(
          `http_headers = ${tomlInlineTable(Object.fromEntries(fixed))}`,
        );
      if (fromEnv.length)
        lines.push(
          `env_http_headers = ${tomlInlineTable(Object.fromEntries(fromEnv))}`,
        );
    }
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}

function codexAddCommand(server) {
  if (server.transport !== "stdio")
    return `codex mcp add ${shellQuote(server.name)} --url ${shellQuote(server.url)}`;
  // A forwarded variable is passed with its current value from the shell.
  const env = Object.entries(server.env).flatMap(([key, value]) => [
    "--env",
    hasExpansion(value) ? `${key}="$${key}"` : shellQuote(`${key}=${value}`),
  ]);
  return [
    "codex mcp add",
    shellQuote(server.name),
    ...env,
    "--",
    shellQuote(server.command),
    ...server.args.map(shellQuote),
  ].join(" ");
}

function jsonServers(servers, remote, expand = (value) => value) {
  const expandAll = (record) =>
    Object.fromEntries(
      Object.entries(record).map(([key, value]) => [key, expand(value)]),
    );
  servers = servers.map((server) =>
    server.transport === "stdio"
      ? {
          ...server,
          command: expand(server.command),
          args: server.args.map(expand),
          env: expandAll(server.env),
        }
      : {
          ...server,
          url: expand(server.url),
          headers: expandAll(server.headers),
        },
  );
  return JSON.stringify(
    {
      mcpServers: Object.fromEntries(
        servers.map((server) => [
          server.name,
          server.transport === "stdio"
            ? {
                command: server.command,
                ...(server.args.length ? { args: server.args } : {}),
                ...(Object.keys(server.env).length ? { env: server.env } : {}),
              }
            : {
                ...remote(server),
                ...(Object.keys(server.headers).length
                  ? { headers: server.headers }
                  : {}),
              },
        ]),
      ),
    },
    null,
    2,
  );
}

/**
 * Harness variants for an MCP entry, keyed by harness id. `claude-code` comes
 * first with no overrides, so the entry's own install command and config stay
 * the default view. Returns `undefined` when no other harness can be derived.
 */
export function buildMcpHarnessVariants(entry) {
  const servers = parseMcpServers(entry?.configSnippet);
  if (!servers.length) return undefined;
  const variants = { "claude-code": {} };

  if (servers.some((server) => serverStrings(server).some(hasDefaultExpansion)))
    return undefined;

  // Codex documents stdio and streamable HTTP servers only.
  if (servers.every(codexCanExpress)) {
    const config = codexToml(servers);
    variants.codex = {
      installCommand: servers.map(codexAddCommand).join("\n"),
      configSnippet: config,
      fullCopy: config,
      note: "Run the command, or add the config to ~/.codex/config.toml or a project .codex/config.toml.",
    };
  }

  const cursor = jsonServers(
    servers,
    (server) => ({ url: server.url }),
    (value) => value.replace(VARIABLE, "${env:$1}"),
  );
  variants.cursor = {
    installCommand: "",
    configSnippet: cursor,
    fullCopy: cursor,
    note: "Save as .cursor/mcp.json in the project, or ~/.cursor/mcp.json for every project.",
  };

  const gemini = jsonServers(servers, (server) =>
    server.transport === "sse" ? { url: server.url } : { httpUrl: server.url },
  );
  variants.gemini = {
    installCommand: "",
    configSnippet: gemini,
    fullCopy: gemini,
    note: "Merge into ~/.gemini/settings.json, or .gemini/settings.json in the project.",
  };

  return variants;
}

// A TOML multi-line string holding `text` exactly. The literal form needs no
// escaping; it cannot contain three single quotes, so fall back to the basic
// form, which escapes backslashes and double quotes.
function tomlMultiline(text) {
  if (!text.includes("'''")) return `'''\n${text}\n'''`;
  const escaped = text.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `"""\n${escaped}\n"""`;
}

/**
 * Harness variants for an agent entry. Claude Code keeps the entry's own
 * subagent file; Codex gets the same instructions as a custom agent TOML file.
 * Returns `undefined` when the entry has no prompt to carry over.
 */
export function buildAgentHarnessVariants(entry) {
  const slug = String(entry?.slug || "").trim();
  const file = buildSubagentFile(entry);
  if (!slug || !file) return undefined;
  const instructions = file.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, "").trim();
  if (!instructions) return undefined;
  const description = String(entry.cardDescription || entry.description || "")
    .replace(/\s+/g, " ")
    .trim();
  const toml = [
    `name = ${tomlString(slug.replaceAll("-", "_"))}`,
    `description = ${tomlString(description || entry.title || slug)}`,
    `developer_instructions = ${tomlMultiline(instructions)}`,
  ].join("\n");
  return {
    "claude-code": {},
    codex: {
      installCommand: "",
      configSnippet: "",
      fullCopy: toml,
      note: `Save as .codex/agents/${slug}.toml in the project, or under ~/.codex/agents/ for every project.`,
    },
  };
}

/**
 * A rule as the file each harness loads. The rule text is the same everywhere;
 * what differs is the file, its location and the frontmatter that makes the
 * harness apply it in every session.
 *
 * - Cursor: `.cursor/rules/<name>.mdc` with `description` and `alwaysApply`.
 *   A plain `.md` file there is ignored by the rules system.
 *   https://docs.grok.com/build/agents-window/rules
 * - Windsurf and Devin: `.devin/rules/<name>.md` (or `.windsurf/rules/`) with
 *   a `trigger`. https://docs.devin.ai/cli/extensibility/rules
 * - Codex: no rule files; it reads `AGENTS.md`.
 */
export function buildRuleHarnessVariants(entry) {
  const slug = String(entry?.slug || "").trim();
  const hasRule =
    String(entry?.copySnippet || "").trim() || String(entry?.body || "").trim();
  if (!slug || !hasRule) return undefined;
  const rule = String(
    getCopyText({ ...entry, category: "rules" }) || "",
  ).trim();
  // A rule that carries its own frontmatter is already written for one
  // harness; wrapping it in another's would nest two headers.
  if (!rule || rule.startsWith("---")) return undefined;
  const description = JSON.stringify(
    String(entry.cardDescription || entry.description || entry.title || slug)
      .replace(/\s+/g, " ")
      .trim(),
  );
  const file = (frontmatter) =>
    `---\n${frontmatter.join("\n")}\n---\n\n${rule}\n`;
  return {
    "claude-code": {},
    codex: {
      installCommand: "",
      configSnippet: "",
      fullCopy: rule,
      note: "Codex has no rule files. Paste this into AGENTS.md at the repository root.",
    },
    cursor: {
      installCommand: "",
      configSnippet: "",
      fullCopy: file([`description: ${description}`, "alwaysApply: true"]),
      note: `Save as .cursor/rules/${slug}.mdc. Cursor ignores a plain .md file in that folder.`,
    },
    windsurf: {
      installCommand: "",
      configSnippet: "",
      fullCopy: file([`description: ${description}`, "trigger: always_on"]),
      note: `Save as .devin/rules/${slug}.md, or .windsurf/rules/${slug}.md on older Windsurf versions.`,
    },
  };
}
