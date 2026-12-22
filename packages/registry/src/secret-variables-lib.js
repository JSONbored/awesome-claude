/**
 * Keys in a server's settings by name, not by value.
 *
 * A listing shows `"API_KEY": "YOUR_API_KEY"`. A reader who fills that in has
 * a key in plain text in .mcp.json, one commit away from everybody who can read
 * the repository. This writes the name of a variable instead,
 * `"API_KEY": "${API_KEY}"`, which Claude Code replaces, and which
 * mcp-harness-variants-lib.js turns into the form of the other apps.
 */

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const SECRET =
  /(?:^|[_-])(?:api[_-]?key|key|token|secret|password|pass|pwd|jwt|pat)(?:[_-](?:id|value))?$/i;
const NO_SECRET = /(?:^|[_-])(?:tag|sort|public|publishable)[_-]key$/i;
const isSecret = (name) => SECRET.test(name) && !NO_SECRET.test(name);

/** Whether a value is one word or `<an example>`, and not a variable yet. */
const isOneWord = (value) =>
  typeof value === "string" &&
  /^(?:\S+|<[^<>]+>)$/.test(value) &&
  !value.includes("${");

// A name that says which service it is for: ALPIC_TOKEN, but not API_KEY.
const OWN_NAME =
  /^(?!(?:API|ACCESS|AUTH|SERVICE)_)[A-Z][A-Z\d]*(?:_[A-Z\d]+)+$/;

/** The variable for a key in a header, from the example or the server's name. */
function headerVariable(server, example) {
  const own = example.replace(/^<|>$/g, "").replace(/^YOUR_/, "");
  if (OWN_NAME.test(own)) return own;
  const kind = /password|token/i.exec(example)?.[0] ?? "api_key";
  const prefix = server.replace(/[^a-z\d]+/gi, "_").replace(/^_+|_+$/g, "");
  return `${prefix}_${kind}`.replace(/^(?=\d)/, "_").toUpperCase();
}

/** Replaces the keys in one record of settings. Returns whether it did. */
function nameKeys(settings, variableFor) {
  let changed = false;
  for (const [name, value] of Object.entries(
    isRecord(settings) ? settings : {},
  )) {
    const named = variableFor(name, value);
    if (!named) continue;
    settings[name] = named;
    changed = true;
  }
  return changed;
}

/**
 * The config of an MCP listing with the names of variables in the place of
 * keys. Anything else comes back as it is: a snippet that is no such config, a
 * key that is one part of a longer value, and an empty one, which is optional.
 */
export function nameSecretVariables(snippet) {
  let config;
  try {
    config = JSON.parse(String(snippet ?? ""));
  } catch {
    return snippet;
  }
  if (!isRecord(config) || !isRecord(config.mcpServers)) return snippet;
  const changed = Object.entries(config.mcpServers).map(
    ([server, settings]) => [
      nameKeys(settings?.env, (name, value) =>
        isSecret(name) && /^[A-Za-z_]\w*$/.test(name) && isOneWord(value)
          ? `\${${name}}`
          : undefined,
      ),
      nameKeys(settings?.headers, (name, value) => {
        const [, bearer = "", key] = /^(Bearer )?(.*)$/s.exec(String(value));
        return (/^authorization$/i.test(name) || isSecret(name)) &&
          isOneWord(key)
          ? `${bearer}\${${headerVariable(server, key)}}`
          : undefined;
      }),
    ],
  );
  return changed.flat().some(Boolean)
    ? JSON.stringify(config, null, 2)
    : snippet;
}
