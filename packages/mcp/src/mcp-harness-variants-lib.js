/**
 * MCP configs translated from Claude Code's `mcpServers` JSON into the formats
 * other harnesses load. Each format is taken from the harness's own
 * documentation:
 *
 * - Claude app: `mcpServers` in `claude_desktop_config.json`, for programs
 *   only. A web address goes under Connectors.
 *   https://modelcontextprotocol.io/docs/develop/connect-local-servers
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
 * by name (`env_vars`, `env_http_headers`, `bearer_token_env_var`). The Claude
 * app replaces nothing, so its config shows `<VAR>` to fill in.
 *
 * A harness is left out whenever a server cannot be expressed in its format,
 * so a variant that is present is one the harness can load.
 *
 * This file has no imports and exists twice, byte for byte: in
 * packages/registry/src and packages/mcp/src, so the published MCP package
 * stays self-contained. Edit one, copy it to the other;
 * tests/mcp-harness-variants-mirror.test.ts fails when they differ.
 */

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
  if (server.transport !== "stdio") {
    const bearer = bearerTokenVariable(server.headers);
    return [
      `codex mcp add ${shellQuote(server.name)} --url ${shellQuote(server.url)}`,
      ...(bearer ? [`--bearer-token-env-var ${bearer.variable}`] : []),
    ].join(" ");
  }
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

/** A sentence on the variables that a config names, for its note. */
function variablesNote(servers, where) {
  const names = servers
    .flatMap(serverStrings)
    .flatMap((value) => [...value.matchAll(VARIABLE)].map(([, name]) => name));
  if (!names.length) return "";
  const list = [...new Set(names)];
  const last = list.length > 1 ? ` and ${list.pop()}` : "";
  const how = last
    ? `Set them first, ${where}, and take out the ones that you do not use.`
    : `Set it first, ${where}.`;
  return `The config takes ${list.join(", ")}${last} from your environment. ${how}`;
}

/** The setup in the Claude app, where programs and addresses go apart. */
function claudeAppVariant(servers) {
  if (servers.every(({ transport }) => transport === "stdio")) {
    const config = jsonServers(servers, undefined, (value) =>
      value.replace(VARIABLE, "<$1>"),
    );
    const names = servers
      .flatMap(serverStrings)
      .some((value) => value.search(VARIABLE) >= 0);
    return {
      installCommand: "",
      configSnippet: config,
      fullCopy: config,
      note: `In the Claude app, open Settings, Developer, Edit Config, and add this to claude_desktop_config.json.${names ? " Put your own value in the place of each <NAME>: the app does not read variables." : ""}`,
    };
  }
  const [server] = servers;
  // A connector signs in with OAuth and takes no headers.
  if (
    servers.length > 1 ||
    Object.keys(server.headers).length ||
    hasExpansion(server.url)
  )
    return undefined;
  return {
    installCommand: "",
    configSnippet: server.url,
    fullCopy: server.url,
    note: "In the Claude app, open Connectors, add a custom connector and enter this address.",
  };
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

  const claudeNote = variablesNote(
    servers,
    "in your shell or under env in ~/.claude/settings.json",
  );
  if (claudeNote) variants["claude-code"].note = claudeNote;
  const variables = variablesNote(servers, "in your shell");
  const withVariables = (note) => (variables ? `${note} ${variables}` : note);

  const claudeApp = claudeAppVariant(servers);
  if (claudeApp) variants["claude-desktop"] = claudeApp;

  // Codex documents stdio and streamable HTTP servers only.
  if (servers.every(codexCanExpress)) {
    const config = codexToml(servers);
    variants.codex = {
      installCommand: servers.map(codexAddCommand).join("\n"),
      configSnippet: config,
      fullCopy: config,
      note: withVariables(
        "Run the command, or add the config to ~/.codex/config.toml or a project .codex/config.toml.",
      ),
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
    note: withVariables(
      "Save as .cursor/mcp.json in the project, or ~/.cursor/mcp.json for every project.",
    ),
  };

  const gemini = jsonServers(servers, (server) =>
    server.transport === "sse" ? { url: server.url } : { httpUrl: server.url },
  );
  variants.gemini = {
    installCommand: "",
    configSnippet: gemini,
    fullCopy: gemini,
    note: withVariables(
      "Merge into ~/.gemini/settings.json, or .gemini/settings.json in the project.",
    ),
  };

  return variants;
}
