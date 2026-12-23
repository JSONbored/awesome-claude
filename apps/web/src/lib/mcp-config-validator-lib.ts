import { isPinnedPackageSpec, parsePackageSpec } from "@heyclaude/registry/package-spec";

import { getServerSanitization } from "./mcp-config-validator-server-sanitize";
import { SECRET_VALUE_PATTERN } from "./mcp-config-validator-constants";

const SENSITIVE_ENV_PATTERN =
  /(api[_-]?key|auth|authorization|bearer|client[_-]?secret|credential|env|password|private[_-]?key|secret|token|x-api-key)/i;
// The name of a variable, as an app replaces it: ${NAME}, ${env:NAME} in Cursor, or
// ${input:name} in VS Code. One with a default, ${NAME:-value}, can hold a key.
const VARIABLE_PATTERN = /\$\{(?:(?:env:)?[A-Z_][A-Z0-9_]*|input:[\w-]+)\}/i;
const PLACEHOLDER_PATTERN = /(YOUR_|REPLACE_|INSERT_|<[^>]+>|\bxxx+\b|\bTODO\b)/i;
const holdsNoKey = (value: string) =>
  PLACEHOLDER_PATTERN.test(value) ||
  (VARIABLE_PATTERN.test(value) && !SECRET_VALUE_PATTERN.test(value));
const SHELL_OPERATOR_PATTERN = /(?:&&|\|\||[;|`<>]|\$\()/;
const SENSITIVE_SPLIT_ARG_KEYS = new Set([
  "api_key",
  "apikey",
  "auth",
  "authorization",
  "bearer",
  "client_secret",
  "clientsecret",
  "password",
  "private_key",
  "privatekey",
  "secret",
  "token",
  "x_api_key",
  "xapikey",
]);

export type McpConfigServerReport = {
  name: string;
  transport: "stdio" | "remote" | "unknown";
  command?: string;
  /** Without the keys that they held. */
  args: string[];
  url?: string;
  packageName?: string;
  envKeys: string[];
  errors: string[];
  warnings: string[];
};

export type McpConfigValidation = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  servers: McpConfigServerReport[];
  fixedConfigText: string;
  reportText: string;
  redactedSecretCount: number;
};

type RedactedUrlPlaceholder =
  | { kind: "username"; placeholder: string }
  | { kind: "password"; placeholder: string }
  | { kind: "query"; key: string; placeholder: string };

export type SanitizedValue = {
  value: unknown;
  redactedCount: number;
};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function encodeSearchParamValue(value: string) {
  return new URLSearchParams([["", value]]).toString().slice(1);
}

function encodeSearchParamKey(value: string) {
  return new URLSearchParams([[value, ""]]).toString().slice(0, -1);
}

function decodeRedactedPlaceholders(value: string, placeholders: RedactedUrlPlaceholder[]) {
  return placeholders.reduce((decoded, redaction) => {
    if (redaction.kind === "username") {
      return decoded.replace("://$%7BURL_USERNAME%7D", `://${redaction.placeholder}`);
    }
    if (redaction.kind === "password") {
      return decoded.replace(":$%7BURL_PASSWORD%7D@", `:${redaction.placeholder}@`);
    }

    const key = escapeRegExp(encodeSearchParamKey(redaction.key));
    const placeholder = escapeRegExp(encodeSearchParamValue(redaction.placeholder));
    return decoded.replace(
      new RegExp(`([?&]${key}=)${placeholder}(?=([&#]|$))`),
      (_match, prefix: string) => `${prefix}${redaction.placeholder}`,
    );
  }, value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function normalizeServerName(value: string) {
  return value.trim();
}

export function redactEnvValue(key: string, value: unknown) {
  const normalized = String(value ?? "");
  if (!SENSITIVE_ENV_PATTERN.test(key) && !SECRET_VALUE_PATTERN.test(normalized)) {
    return normalized;
  }
  if (!normalized || holdsNoKey(normalized)) return normalized;
  const placeholderKey = key || "SECRET";
  return `\${${placeholderKey.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}}`;
}

export function redactUrlValue(value: string) {
  try {
    const parsed = new URL(value);
    let redacted = false;
    const redactedPlaceholders: RedactedUrlPlaceholder[] = [];
    if (parsed.username) {
      const placeholder = "${URL_USERNAME}";
      parsed.username = placeholder;
      redactedPlaceholders.push({ kind: "username", placeholder });
      redacted = true;
    }
    if (parsed.password) {
      const placeholder = "${URL_PASSWORD}";
      parsed.password = placeholder;
      redactedPlaceholders.push({ kind: "password", placeholder });
      redacted = true;
    }
    for (const [key, queryValue] of parsed.searchParams.entries()) {
      if (
        (SENSITIVE_ENV_PATTERN.test(key) || SECRET_VALUE_PATTERN.test(queryValue)) &&
        !holdsNoKey(queryValue)
      ) {
        const placeholder = `\${${key.toUpperCase().replace(/[^A-Z0-9_]/g, "_") || "SECRET"}}`;
        parsed.searchParams.set(key, placeholder);
        redactedPlaceholders.push({ kind: "query", key, placeholder });
        redacted = true;
      }
    }
    const serialized = decodeRedactedPlaceholders(parsed.toString(), redactedPlaceholders);
    const fallback = redactEnvValue("url", serialized);
    return {
      value: fallback,
      redactedCount: redacted || fallback !== serialized ? 1 : 0,
    };
  } catch {
    const fallback = redactEnvValue("url", value);
    return {
      value: fallback,
      redactedCount: fallback === value ? 0 : 1,
    };
  }
}

export function resolveRedactionPlaceholder(rawKey: string) {
  const placeholderKey = rawKey.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  return placeholderKey.replace(/^_+$/, "") || "SECRET";
}

export function redactArgValue(value: string) {
  const normalized = value.trim();
  if (!normalized) return { value, redactedCount: 0 };
  if (/^https?:\/\//i.test(normalized)) return redactUrlValue(normalized);
  const equalIndex = normalized.indexOf("=");
  if (equalIndex > 0) {
    const rawKey = normalized.slice(0, equalIndex);
    const rawValue = normalized.slice(equalIndex + 1);
    if (
      (SENSITIVE_ENV_PATTERN.test(rawKey) || SECRET_VALUE_PATTERN.test(rawValue)) &&
      !holdsNoKey(rawValue)
    ) {
      const placeholder = resolveRedactionPlaceholder(rawKey);
      return {
        value: `${rawKey}=\${${placeholder}}`,
        redactedCount: 1,
      };
    }
  }
  if (SECRET_VALUE_PATTERN.test(normalized)) {
    return { value: "${SECRET}", redactedCount: 1 };
  }
  return { value, redactedCount: 0 };
}

export function splitArgPlaceholder(value: string) {
  const normalized = value.trim();
  if (!normalized.startsWith("-") || normalized.includes("=")) return "";
  const key = normalized
    .replace(/^-+/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return SENSITIVE_SPLIT_ARG_KEYS.has(key) ? key.toUpperCase().replace(/[^A-Z0-9_]/g, "_") : "";
}

export function redactArgArray(values: unknown[]): SanitizedValue {
  let redactedCount = 0;
  let pendingPlaceholder = "";
  const sanitizedItems = values.map((item) => {
    if (typeof item !== "string") {
      pendingPlaceholder = "";
      const sanitized = sanitizeConfigValue("args", item);
      redactedCount += sanitized.redactedCount;
      return sanitized.value;
    }

    const normalized = item.trim();
    if (
      pendingPlaceholder &&
      normalized &&
      !normalized.startsWith("-") &&
      !holdsNoKey(normalized)
    ) {
      const placeholder = pendingPlaceholder;
      redactedCount += 1;
      pendingPlaceholder = "";
      return `\${${resolveRedactionPlaceholder(placeholder)}}`;
    }

    const sanitized = redactArgValue(item);
    redactedCount += sanitized.redactedCount;
    pendingPlaceholder = splitArgPlaceholder(item);
    return sanitized.value;
  });
  return { value: sanitizedItems, redactedCount };
}

export function sanitizeConfigValue(key: string, value: unknown): SanitizedValue {
  if (Array.isArray(value)) {
    if (key.toLowerCase() === "args") return redactArgArray(value);
    let redactedCount = 0;
    const sanitizedItems = value.map((item) => {
      const sanitized = sanitizeConfigValue(key, item);
      redactedCount += sanitized.redactedCount;
      return sanitized.value;
    });
    return { value: sanitizedItems, redactedCount };
  }

  if (isRecord(value)) {
    let redactedCount = 0;
    const entries = Object.entries(value).map(([entryKey, entryValue]) => {
      const sanitized = sanitizeConfigValue(entryKey, entryValue);
      redactedCount += sanitized.redactedCount;
      return [entryKey, sanitized.value];
    });
    return { value: Object.fromEntries(entries), redactedCount };
  }

  const normalized = String(value ?? "");
  if (typeof value === "string" && key.toLowerCase() === "url") {
    return redactUrlValue(normalized);
  }
  if (typeof value === "string" && key.toLowerCase() === "args") {
    return redactArgValue(normalized);
  }
  const redacted = redactEnvValue(key, normalized);
  if (redacted !== normalized) {
    return {
      value: redacted,
      redactedCount: 1,
    };
  }

  return {
    value,
    redactedCount: 0,
  };
}

// An image with a namespace, and the options of `docker run` that take the next word.
const DOCKER_IMAGE =
  /^(?:[a-z\d-]+(?:\.[a-z\d-]+)+(?::\d+)?\/)?[a-z\d][\w.-]*(?:\/[a-z\d][\w.-]*)+(?::[\w.-]+)?(?:@sha256:[\da-f]+)?$/;
const DOCKER_VALUE_OPTION =
  /^(?:-[eevpuwlmh]|--(?:env|env-file|volume|publish|user|workdir|label|memory|hostname|name|network|net|mount|platform|entrypoint|add-host|cpus|pull|restart|cap-add|cap-drop|security-opt|tmpfs|ulimit|dns|gpus|log-driver))$/;

/** What `docker run` starts. The name behind `-e` is a variable, not the image. */
function dockerImage(args: string[]) {
  const words = args.filter((_, index) => !DOCKER_VALUE_OPTION.test(args[index - 1] ?? ""));
  return words.find((word) => DOCKER_IMAGE.test(word)) ?? firstPackageOperand(words);
}

// First package operand of a runner's args: the first token that is neither a
// flag nor the `--` separator. The package is the first operand regardless of
// where `--` sits, so this works for both `<runner> pkg -- args` (args follow
// the package) and `<runner> -- pkg` (the separator precedes the package).
export function firstPackageOperand(args: string[]) {
  return args.find((arg) => arg && arg !== "--" && !arg.startsWith("-")) || "";
}

export function commandName(command: string) {
  const base =
    command
      .trim()
      .split(/[\\/]/)
      .pop()
      ?.replace(/^["']|["']$/g, "")
      .toLowerCase() || "";
  return base.replace(/\.(?:bat|cmd|com|exe|ps1)$/i, "");
}

export function packageRunnerName(command: string, args: string[]) {
  const lower = commandName(command);
  if (["npx", "uvx", "bunx"].includes(lower)) return lower;
  if ((lower === "pnpm" || lower === "yarn") && args.includes("dlx")) {
    return `${lower} dlx`;
  }
  if (lower === "npm" && args.some((arg) => ["exec", "x"].includes(arg))) {
    return "npm exec";
  }
  // Match packageFromRunner's docker detection so unpinned `docker run <image>`
  // configs get the same pin-version warning as npx/uvx/bunx runners.
  if (lower === "docker" && args.includes("run")) {
    return "docker run";
  }
  return "";
}

export function packageFromRunner(command: string, args: string[]) {
  const lower = commandName(command);
  if (lower === "npx") return firstPackageOperand(args);
  if (["uvx", "bunx"].includes(lower)) return firstPackageOperand(args);
  if (lower === "pnpm" || lower === "yarn") {
    const runnerIndex = args.findIndex((arg) => arg === "dlx");
    return firstPackageOperand(runnerIndex >= 0 ? args.slice(runnerIndex + 1) : args);
  }
  if (lower === "npm") {
    const runnerIndex = args.findIndex((arg) => ["exec", "x"].includes(arg));
    return firstPackageOperand(runnerIndex >= 0 ? args.slice(runnerIndex + 1) : args);
  }
  if (lower === "docker") {
    const runIndex = args.findIndex((arg) => arg === "run");
    return runIndex >= 0 ? dockerImage(args.slice(runIndex + 1)) : "";
  }
  return "";
}

export function isLocalMcpHost(hostname: string) {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host === "0.0.0.0") {
    return true;
  }
  const ipv4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  return Boolean(ipv4 && Number(ipv4[1]) === 127);
}

/** Where an app keeps its servers: most of them, VS Code, and Zed. */
const SERVER_LISTS = ["mcpServers", "servers", "context_servers"];

export function extractServers(payload: unknown) {
  if (!isRecord(payload)) {
    return { list: "mcpServers", servers: {}, rootError: "Config must be a JSON object." };
  }
  for (const list of SERVER_LISTS) {
    const servers = payload[list];
    // A single server can be called "servers", too.
    if (isRecord(servers) && !("command" in servers || "url" in servers))
      return { list, servers, wrapped: false };
  }
  const directServerShape =
    Object.keys(payload).length > 0 &&
    Object.values(payload).every(
      (value) => isRecord(value) && ("command" in value || "url" in value),
    );
  if (directServerShape) return { list: "mcpServers", servers: payload, wrapped: true };
  return {
    list: "mcpServers",
    servers: {},
    rootError: "Config must include an mcpServers object, or servers for VS Code.",
  };
}

export function validateServer(name: string, raw: unknown) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const normalizedName = normalizeServerName(name);

  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(normalizedName)) {
    errors.push(
      "Server name must be 1-64 characters of letters, numbers, dot, underscore, or dash.",
    );
  }
  if (!isRecord(raw)) {
    return {
      name: normalizedName || name,
      transport: "unknown" as const,
      args: [],
      envKeys: [],
      errors: ["Server config must be an object."],
      warnings,
      sanitized: {},
      redactedSecretCount: 0,
    };
  }

  const hasCommand = "command" in raw;
  const command = typeof raw.command === "string" ? raw.command.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const args = asStringArray(raw.args);
  const env = isRecord(raw.env) ? raw.env : {};
  const envKeys = Object.keys(env).sort();
  const { sanitizedRawValue, sanitizedArgs, redactedSecretCount } = getServerSanitization(raw);
  const sanitized = {
    ...sanitizedRawValue,
    ...(command ? { command } : {}),
  };

  if (!command && !url) {
    errors.push("Server must define command for stdio or url for remote transport.");
  }
  if (hasCommand && typeof raw.command !== "string") {
    errors.push("command must be a string.");
  }
  if ("args" in raw && !Array.isArray(raw.args)) {
    errors.push("args must be an array of strings.");
  }
  if ("args" in raw && Array.isArray(raw.args) && args.length !== raw.args.length) {
    errors.push("args must contain only strings.");
  }
  if ("env" in raw && !isRecord(raw.env)) {
    errors.push("env must be an object of environment variables.");
  }
  if (command && SHELL_OPERATOR_PATTERN.test(command)) {
    errors.push("command must be an executable name/path, not a shell pipeline.");
  }
  for (const [index, arg] of args.entries()) {
    if (SHELL_OPERATOR_PATTERN.test(arg)) {
      warnings.push(`Argument contains shell-like syntax: ${sanitizedArgs[index] ?? "${SECRET}"}`);
    }
  }
  const packageName = command ? packageFromRunner(command, args) : "";
  const runnerName = command ? packageRunnerName(command, args) : "";
  if (command) {
    if (["npx", "uvx", "bunx"].includes(commandName(command)) && !packageName) {
      errors.push(`${command} server is missing a package name in args.`);
    }
    if (packageName && runnerName && !isPinnedPackageSpec(packageName)) {
      const parsed = parsePackageSpec(packageName);
      const suggestedName = parsed?.name || packageName;
      warnings.push(
        `${runnerName} runs unpinned package ${packageName}; pin an exact version such as ${suggestedName}@1.2.3 before granting MCP tool access.`,
      );
    }
  }
  if (url) {
    try {
      const parsed = new URL(url);
      const isLocal = isLocalMcpHost(parsed.hostname);
      if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
        warnings.push("Remote MCP URLs should use HTTPS unless they are localhost.");
      }
    } catch {
      errors.push("url must be a valid URL.");
    }
  }
  for (const [key, value] of Object.entries(env)) {
    const normalizedValue = String(value ?? "");
    if (SENSITIVE_ENV_PATTERN.test(key) && normalizedValue && !holdsNoKey(normalizedValue)) {
      warnings.push(`${key} looks secret-like and was redacted from output.`);
    }
    if (PLACEHOLDER_PATTERN.test(normalizedValue)) {
      warnings.push(`${key} is still a placeholder.`);
    }
  }

  return {
    name: normalizedName || name,
    transport: url ? ("remote" as const) : command ? ("stdio" as const) : ("unknown" as const),
    command,
    args: sanitizedArgs,
    url: typeof sanitizedRawValue.url === "string" ? sanitizedRawValue.url : url,
    packageName: command ? packageFromRunner(command, sanitizedArgs) : "",
    envKeys,
    errors,
    warnings: [...new Set(warnings)],
    sanitized,
    redactedSecretCount,
  };
}

export function buildReportText(result: Omit<McpConfigValidation, "reportText">) {
  const lines = [
    `MCP config validation: ${result.ok ? "pass" : "blocked"}`,
    `Servers: ${result.servers.length}`,
    `Errors: ${result.errors.length}`,
    `Warnings: ${result.warnings.length}`,
    `Redacted secrets: ${result.redactedSecretCount}`,
  ];

  for (const server of result.servers) {
    lines.push(
      "",
      `## ${server.name}`,
      `Transport: ${server.transport}`,
      server.packageName ? `Package: ${server.packageName}` : "",
      server.url ? `URL: ${server.url}` : "",
      server.envKeys.length ? `Env keys: ${server.envKeys.join(", ")}` : "Env keys: none",
    );
    for (const error of server.errors) lines.push(`- Error: ${error}`);
    for (const warning of server.warnings) lines.push(`- Warning: ${warning}`);
  }

  return lines.filter(Boolean).join("\n");
}
