/**
 * Keys in a server's settings by name, not by value.
 *
 * A listing shows `"API_KEY": "YOUR_API_KEY"`. A reader who fills that in has
 * a key in plain text in .mcp.json, one commit away from everybody who can read
 * the repository. This writes the name of a variable instead,
 * `"API_KEY": "${API_KEY}"`, which Claude Code replaces, and which
 * mcp-harness-variants-lib.js turns into the form of the other apps.
 *
 * It leaves an example as it is where a variable could do harm: under a name
 * that many programs use, such as API_TOKEN, for a private key, which must be
 * the one that the reader picks for this server, and for a key that calls
 * itself optional, because Claude Code hands an unset variable on as text.
 */

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const SECRET =
  /(?:^|[_-])(?:api[_-]?key|key|token|secret|password|pass|pwd|jwt|pat)(?:[_-](?:id|value))?$/i;
const NO_SECRET = /(?:^|[_-])(?:tag|sort|public|publishable)[_-]key$/i;
const isSecret = (name) => SECRET.test(name) && !NO_SECRET.test(name);
const COMMON_NAME =
  /^(?:(?:API|ACCESS|APP|AUTH|CLIENT|DB|DATABASE|PAT|SERVICE|USER)_?)*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|PWD|JWT|PAT|VALUE)$/i;

/**
 * Whether a value is an example of a key: one word or `<an example>`, no
 * variable yet, and nothing that calls itself optional.
 */
const isExample = (value) =>
  typeof value === "string" &&
  /^(?:\S+|<[^<>]+>)$/.test(value) &&
  !value.includes("${") &&
  !/optional/i.test(value);

/** Whether a server's `env` can take this key from a variable of that name. */
function canName(name, env) {
  // Another service with Amazon's interface must not get Amazon's keys.
  const isAmazon =
    /^AWS_/.test(name) &&
    Object.keys(env).some((key) => /^AWS_ENDPOINT/.test(key));
  return (
    /^[A-Za-z_]\w*$/.test(name) &&
    isSecret(name) &&
    !/private_?key/i.test(name) &&
    !COMMON_NAME.test(name) &&
    !isAmazon
  );
}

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
        canName(name, settings.env) && isExample(value)
          ? `\${${name}}`
          : undefined,
      ),
      nameKeys(settings?.headers, (name, value) => {
        const [, bearer = "", key] = /^(Bearer )?(.*)$/s.exec(String(value));
        return (/^authorization$/i.test(name) || isSecret(name)) &&
          isExample(key)
          ? `${bearer}\${${headerVariable(server, key)}}`
          : undefined;
      }),
    ],
  );
  return changed.flat().some(Boolean)
    ? JSON.stringify(config, null, 2)
    : snippet;
}
