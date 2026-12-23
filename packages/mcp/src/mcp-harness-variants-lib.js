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
 * - VS Code: `mcpServers` in `.mcp.json`, for Copilot. Its older
 *   `.vscode/mcp.json` has another form, and goes in 2027.
 *   https://code.visualstudio.com/docs/agents/reference/mcp-configuration
 * - Devin Desktop, once Windsurf: `mcpServers` in `mcp_config.json`.
 *   https://docs.devin.ai/windsurf/plugins/cascade/mcp
 * - Zed: `context_servers` in `settings.json`. https://zed.dev/docs/ai/mcp
 * - Gemini CLI: `mcpServers` in `settings.json`, where `httpUrl` is streamable
 *   HTTP and `url` is SSE.
 *   https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md
 *
 * Claude Code expands `${VAR}` in a config. Cursor and Devin write that
 * `${env:VAR}`, Gemini CLI and VS Code read it as is, though VS Code only does
 * so in an address that is one as written. Codex has no expansion: it forwards variables by name
 * (`env_vars`, `env_http_headers`, `bearer_token_env_var`). The Claude app and
 * Zed replace nothing. Where an app cannot take a variable, its config shows
 * `<VAR>` to fill in.
 *
 * A harness is left out whenever a server cannot be expressed in its format,
 * so a variant that is present is one the harness can load. A config with a
 * setting that they have in another form or not at all, such as `timeout`,
 * stays with Claude Code.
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
        ...(typeof server.oauth?.clientId === "string"
          ? { clientId: server.oauth.clientId }
          : {}),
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

/** The settings that the forms of the other apps can carry. */
const CARRIED = new Set(["type", "url", "command", "args", "env", "headers"]);

/** What a config has besides these, which another app's form would lose. */
export function lostSettings(snippet) {
  const { mcpServers, ...rest } = JSON.parse(snippet);
  return [
    ...Object.keys(rest),
    ...Object.values(mcpServers)
      .flatMap(Object.keys)
      .filter((key) => !CARRIED.has(key)),
  ];
}

const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;
export const shellQuote = (value) =>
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
const isVariable = (value) => WHOLE_VARIABLE.test(value);
// `${VAR:-default}` has no equivalent outside Claude Code.
const hasOtherExpansion = (value) => value.replace(VARIABLE, "").includes("${");

const serverStrings = (server) =>
  server.transport === "stdio"
    ? [server.command, ...server.args, ...Object.values(server.env)]
    : [server.url, ...Object.values(server.headers)];

/** `<VAR>` for each variable, where an app puts none in. */
const fillIn = (value) => value.replace(VARIABLE, "<$1>");

const isMcpRemote = ({ command, args }) =>
  [command, ...args].some((word) => /^mcp-remote(?:@|$)/.test(word));

/**
 * A server as Codex can have it. It passes a variable on under its own name and
 * expands none in a value, so one stands only where Codex passes it on.
 */
function forCodex(server) {
  // `codex mcp add` takes no other characters.
  const name = server.name.replace(/[^\w:@/.-]+/g, "-");
  if (server.transport !== "stdio") {
    const bearer = bearerTokenVariable(server.headers);
    const headers = Object.entries(server.headers).map(([key, value]) => [
      key,
      key === bearer?.key || isVariable(value) ? value : fillIn(value),
    ]);
    return {
      ...server,
      name,
      url: fillIn(server.url),
      headers: Object.fromEntries(headers),
    };
  }
  const env = Object.fromEntries(
    Object.entries(server.env).map(([key, value]) => {
      const own = `\${${key}}`;
      return [key, isVariable(value) && isVariable(own) ? own : fillIn(value)];
    }),
  );
  const args = server.args.map((arg, index) => {
    if (server.args[index - 1] !== "--header" || !isMcpRemote(server))
      return fillIn(arg);
    // mcp-remote expands these itself, from what it is started with.
    for (const [, needed] of arg.matchAll(VARIABLE))
      env[needed] ??= `\${${needed}}`;
    return arg;
  });
  return { ...server, name, command: fillIn(server.command), args, env };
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
        isVariable(server.env[key]),
      );
      if (forwarded.length)
        lines.push(`env_vars = [${forwarded.map(tomlString).join(", ")}]`);
      const fixed = Object.entries(server.env).filter(
        ([, value]) => !isVariable(value),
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
      const fixed = rest.filter(([, value]) => !isVariable(value));
      const fromEnv = rest
        .filter(([, value]) => isVariable(value))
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

/** `codex mcp add` for a server, or nothing where it has no option for a header. */
function codexAddCommand(server) {
  if (server.transport !== "stdio") {
    const bearer = bearerTokenVariable(server.headers);
    if (Object.keys(server.headers).some((key) => key !== bearer?.key))
      return "";
    return [
      `codex mcp add ${shellQuote(server.name)} --url ${shellQuote(server.url)}`,
      ...(bearer ? [`--bearer-token-env-var ${bearer.variable}`] : []),
    ].join(" ");
  }
  // A forwarded variable is passed with its current value from the shell.
  const env = Object.entries(server.env).flatMap(([key, value]) => [
    "--env",
    isVariable(value) ? `${key}="$${key}"` : shellQuote(`${key}=${value}`),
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

/**
 * Whether the program replaces the variables of an argument itself. mcp-remote
 * does that behind `--header`, with what its own `env` holds.
 */
export function isFilledByProgram(args, index, env) {
  const names = [...args[index].matchAll(VARIABLE)].map(([, name]) => name);
  return (
    args[index - 1] === "--header" &&
    names.length > 0 &&
    names.every((name) => Object.hasOwn(env, name))
  );
}

/**
 * The servers as JSON. An app has its own fields for an address, writes a
 * variable in its own way, and can have more fields and another name for the
 * list.
 */
function jsonServers(
  servers,
  remote,
  expand = (value) => value,
  { list = "mcpServers", server: whole = (_, fields) => fields } = {},
) {
  const expandAll = (record) =>
    Object.fromEntries(
      Object.entries(record).map(([key, value]) => [key, expand(value)]),
    );
  servers = servers.map((server) =>
    server.transport === "stdio"
      ? {
          ...server,
          command: expand(server.command),
          args: server.args.map((arg, index) =>
            isFilledByProgram(server.args, index, server.env)
              ? arg
              : expand(arg),
          ),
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
      [list]: Object.fromEntries(
        servers.map((server) => [
          server.name,
          whole(
            server,
            server.transport === "stdio"
              ? {
                  command: server.command,
                  ...(server.args.length ? { args: server.args } : {}),
                  ...(Object.keys(server.env).length
                    ? { env: server.env }
                    : {}),
                }
              : {
                  ...remote(server),
                  ...(Object.keys(server.headers).length
                    ? { headers: server.headers }
                    : {}),
                },
          ),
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
    .map((server) => ({
      ...server,
      args: server.args?.filter(
        (_, index) => !isFilledByProgram(server.args, index, server.env),
      ),
    }))
    .flatMap(serverStrings)
    .flatMap((value) => [...value.matchAll(VARIABLE)].map(([, name]) => name));
  if (!names.length) return "";
  const list = [...new Set(names)];
  const last = list.length > 1 ? ` and ${list.pop()}` : "";
  const how = last
    ? `Set them first, ${where}, and take out the ones that you do not use.`
    : `Set it first, ${where}, or take it out if the server works without it.`;
  return `The config takes ${list.join(", ")}${last} from your environment. ${how}`;
}

const EXAMPLE =
  /<[^<>]+>|\byour[-_ ]|\/path\/|\bexample\.(?:com|org|net)\b|x{4}/i;
/** A sentence on the examples in a config that is right apart from them. */
const examplesNote = (servers) =>
  servers.flatMap(serverStrings).some((value) => EXAMPLE.test(value))
    ? "Put your own values in the place of the examples first."
    : "";

/** A sentence on what the reader has to put into a config. */
const fillInNote = (config) =>
  /<[A-Za-z_]\w*>/.test(config)
    ? "Put your own value in the place of each <NAME>."
    : "";

/** The setup in Codex: its command, where that carries all of it, and its file. */
function codexVariant(servers) {
  const config = codexToml(servers);
  const commands = servers.map(codexAddCommand);
  const isComplete = commands.every(Boolean);
  return {
    installCommand: isComplete ? commands.join("\n") : "",
    configSnippet: config,
    fullCopy: config,
    note: [
      `${isComplete ? "Run the command, or add the config" : "Add this"} to ~/.codex/config.toml or a project .codex/config.toml.`,
      variablesNote(servers, "in your shell"),
      fillInNote(config),
    ]
      .filter(Boolean)
      .join(" "),
  };
}

// Claude connects from its own servers: over HTTPS, on the usual port, and to
// an address that the internet knows.
function isConnectorAddress(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    /\.[a-z][a-z\d-]*$/i.test(url.hostname) &&
    !/\.(?:local|internal|test|localhost)$/i.test(url.hostname)
  );
}

// A value that the reader puts in: <NAME>, ${NAME}, YOUR_NAME or ACCOUNT.
const PLACEHOLDER = /<[^>]+>|\$\{[^}]+\}|[A-Z][A-Z\d_]{3,}/g;

/** How the Claude app sends the headers of a server, from its own form. */
function connectorHeaders(headers) {
  const isKey = ([name, value]) =>
    /^authorization$/i.test(name) || value.search(VARIABLE) >= 0;
  const keys = Object.entries(headers).filter(isKey);
  const others = Object.entries(headers).filter((header) => !isKey(header));
  if (keys.length > 1) return undefined;
  const steps = [];
  if (keys.length) {
    const [[name, value]] = keys;
    const prefix = /^(\w+) /.exec(value)?.[1];
    const how = !/^authorization$/i.test(name)
      ? `Custom header, ${name}`
      : prefix === "Bearer"
        ? "Authorization: Bearer"
        : `Authorization (no prefix)${prefix ? `, with ${prefix} in front of the key` : ""}`;
    steps.push(`Under Sign-in method, pick API key and send it as ${how}.`);
  }
  if (others.length)
    steps.push(
      `Under Other options, add ${others.map(([name, value]) => `the header ${name}: ${value}`).join(" and ")}.`,
    );
  return steps.join(" ");
}

/** The setup in the Claude app, where programs and addresses go apart. */
function claudeAppVariant(servers) {
  if (servers.every(({ transport }) => transport === "stdio")) {
    const config = jsonServers(servers, undefined, fillIn);
    const names = config !== jsonServers(servers);
    return {
      installCommand: "",
      configSnippet: config,
      fullCopy: config,
      note: `In the Claude app, open Settings, Developer, Edit Config, and add this to claude_desktop_config.json.${names ? " Put your own value in the place of each <NAME>: the app does not read variables." : ""}`,
    };
  }
  const [server] = servers;
  const address = fillIn(server.url ?? "");
  const headers = connectorHeaders(server.headers ?? {});
  if (servers.length > 1 || !isConnectorAddress(address)) return undefined;
  if (headers === undefined) return undefined;
  const missing = address.match(PLACEHOLDER);
  return {
    installCommand: "",
    configSnippet: address,
    fullCopy: address,
    note: [
      "In the Claude app, open Connectors, add a custom connector and enter this address.",
      missing
        ? `Put your own value in the place of ${missing.join(", ")}.`
        : "",
      server.clientId
        ? `Enter ${server.clientId} as the OAuth client ID, under Advanced settings.`
        : "",
      headers,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

// What the other one-click installs accept too (mcp-install-config-lib.js): one
// of the two package runners, or an address that is encrypted or local.
function opensInOneClick({ url, command }) {
  if (url === undefined) return /^(npx|uvx)$/.test(command);
  if (url.match(PLACEHOLDER)) return false;
  try {
    const { protocol, hostname, username, password } = new URL(url);
    return (
      !username &&
      !password &&
      (protocol === "https:" ||
        (protocol === "http:" && /^(localhost|127[\d.]+)$/.test(hostname)))
    );
  } catch {
    return false;
  }
}

/**
 * A link that opens an app with the config of its variant filled in, for the
 * person to confirm. There is none while a value of the reader is missing from
 * the address.
 * https://docs.grok.com/build/agents-window/mcp/install-links
 */
export function setupLink(harness, snippet, title) {
  if (
    harness === "claude-desktop" &&
    isConnectorAddress(snippet) &&
    !snippet.match(PLACEHOLDER)
  ) {
    return `https://claude.ai/customize/connectors?${new URLSearchParams({
      modal: "add-custom-connector",
      connectorName: title.replace(
        / MCP( Server)?( for Claude( Code)?)?$/i,
        "",
      ),
      connectorUrl: snippet,
    })}`;
  }
  if (harness !== "cursor") return undefined;
  const servers = Object.entries(JSON.parse(snippet).mcpServers);
  const [[name, server]] = servers;
  if (servers.length > 1 || !opensInOneClick(server)) return undefined;
  const bytes = new TextEncoder().encode(JSON.stringify(server));
  return `cursor://anysphere.cursor-deeplink/mcp/install?${new URLSearchParams({
    name,
    config: btoa(String.fromCharCode(...bytes)),
  })}`;
}

/**
 * Harness variants for an MCP entry, keyed by harness id. `claude-code` comes
 * first with no overrides, so the entry's own install command and config stay
 * the default view. Returns `undefined` when no other harness can be derived.
 * An entry whose server supports only some of them names these.
 */
export function buildMcpHarnessVariants(entry) {
  const servers = parseMcpServers(entry?.configSnippet);
  if (!servers.length) return undefined;
  const variants = { "claude-code": {} };

  if (servers.some((server) => serverStrings(server).some(hasOtherExpansion)))
    return undefined;

  const claudeNote = [
    examplesNote(servers),
    variablesNote(
      servers,
      "in your shell or under env in ~/.claude/settings.json",
    ),
  ]
    .filter(Boolean)
    .join(" ");
  if (claudeNote) variants["claude-code"].note = claudeNote;
  const lost = lostSettings(entry.configSnippet);
  const claudeApp = claudeAppVariant(servers);
  // A connector takes an OAuth client, too. The other apps would need one of
  // their own, because it comes with the addresses that may use it.
  if (claudeApp && lost.every((key) => key === "oauth"))
    variants["claude-desktop"] = claudeApp;
  const supported = entry.supportedPlatforms;
  const ofSupported = () =>
    supported
      ? Object.fromEntries(
          Object.entries(variants).filter(([id]) => supported.includes(id)),
        )
      : variants;
  if (lost.length) return ofSupported();

  const variables = variablesNote(servers, "in your shell");
  const withVariables = (note) => (variables ? `${note} ${variables}` : note);

  // Codex documents stdio and streamable HTTP servers only.
  if (servers.every(({ transport }) => transport !== "sse"))
    variants.codex = codexVariant(servers.map(forCodex));

  const file = (config, note) => ({
    installCommand: "",
    configSnippet: config,
    fullCopy: config,
    note,
  });
  const inEnv = (value) => value.replace(VARIABLE, "${env:$1}");
  variants.cursor = file(
    jsonServers(servers, ({ url }) => ({ url }), inEnv),
    withVariables(
      "Save as .cursor/mcp.json in the project, or ~/.cursor/mcp.json for every project.",
    ),
  );

  // VS Code replaces a variable in an address only if that can be read as one
  // before, and leaves no setting to a guess.
  const inVsCode = servers.map((server) => ({
    ...server,
    name: server.name.replace(/\s+/g, "-"),
    ...(server.url && !URL.canParse(server.url) && { url: fillIn(server.url) }),
  }));
  const vscode = jsonServers(inVsCode, ({ url }) => ({ url }), undefined, {
    server: ({ transport }, fields) => ({
      type: transport,
      ...fields,
      tools: ["*"],
    }),
  });
  variants.vscode = file(
    vscode,
    [
      "Add to .mcp.json in the project, or ~/.copilot/mcp-config.json for every project. Copilot in VS Code reads both.",
      variablesNote(inVsCode, "in your shell"),
      fillInNote(vscode),
    ]
      .filter(Boolean)
      .join(" "),
  );

  variants.windsurf = file(
    jsonServers(
      servers,
      ({ url, transport }) =>
        transport === "sse" ? { url, transport } : { url },
      inEnv,
    ),
    withVariables(
      "Merge into ~/.config/devin/mcp_config.json (%AppData%\\devin\\mcp_config.json on Windows), or .devin/mcp_config.json in the project. Windsurf is called Devin Desktop now.",
    ),
  );

  variants.gemini = file(
    jsonServers(servers, ({ url, transport }) =>
      transport === "sse" ? { url } : { httpUrl: url },
    ),
    withVariables(
      "Merge into ~/.gemini/settings.json, or .gemini/settings.json in the project.",
    ),
  );

  // Zed documents stdio and streamable HTTP servers only.
  if (servers.every(({ transport }) => transport !== "sse")) {
    const zed = jsonServers(servers, ({ url }) => ({ url }), fillIn, {
      list: "context_servers",
    });
    variants.zed = file(
      zed,
      [
        'Merge into Zed\'s settings. The command "zed: open settings file" opens them.',
        fillInNote(zed),
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  return ofSupported();
}
