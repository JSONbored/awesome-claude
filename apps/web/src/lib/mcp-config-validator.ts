import {
  extractServers,
  isRecord,
  sanitizeConfigValue,
  validateServer,
  type McpConfigValidation,
} from "@/lib/mcp-config-validator-lib";

export type { McpConfigServerReport, McpConfigValidation } from "@/lib/mcp-config-validator-lib";

export { SECRET_VALUE_PATTERN } from "@/lib/mcp-config-validator-constants";

/** Reads JSON with comments and trailing commas, or gives undefined. Text in quotes stays. */
function parseWithComments(text: string): unknown {
  const plain = text
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, quoted) => quoted ?? " ")
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, quoted) => quoted ?? "");
  try {
    return JSON.parse(plain);
  } catch {
    return undefined;
  }
}

const unread = (error: string): McpConfigValidation => ({
  ok: false,
  errors: [error],
  warnings: [],
  servers: [],
  fixedConfigText: "",
  redactedSecretCount: 0,
});

export function validateMcpConfigText(input: string): McpConfigValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const normalizedInput = String(input || "").trim();

  if (!normalizedInput) return unread("Paste a config first.");
  if (normalizedInput.length > 100_000)
    return unread("This is too long. Paste only the part with the servers.");
  if (/^\s*\[mcp_servers\b/m.test(normalizedInput))
    return unread("This is the TOML of Codex. The check reads JSON, as the other apps have it.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(normalizedInput);
  } catch (error) {
    parsed = parseWithComments(normalizedInput);
    if (parsed === undefined)
      return unread(
        `The JSON has a mistake. ${error instanceof Error ? error.message : ""}`.trim(),
      );
    warnings.push(
      "The file has comments or a comma too many. VS Code and Zed read it anyway, Claude Code and the Claude app do not.",
    );
  }

  const extracted = extractServers(parsed);
  if (extracted.rootError) errors.push(extracted.rootError);
  if (extracted.wrapped) {
    warnings.push(
      'The servers stand alone. In the file of an app, they go into a block "mcpServers".',
    );
  }

  const reports = Object.entries(extracted.servers).map(([name, value]) =>
    validateServer(name, value, extracted.list),
  );
  let rootRedactedSecretCount = 0;
  const sanitizedRootConfig = Object.fromEntries(
    isRecord(parsed) && !extracted.wrapped
      ? Object.entries(parsed)
          .filter(([key]) => key !== extracted.list)
          .map(([key, value]) => {
            const sanitized = sanitizeConfigValue(key, value);
            rootRedactedSecretCount += sanitized.redactedCount;
            return [key, sanitized.value];
          })
      : [],
  );
  const redactedSecretCount = reports.reduce(
    (count, report) => count + report.redactedSecretCount,
    rootRedactedSecretCount,
  );
  const sanitizedConfig = {
    ...sanitizedRootConfig,
    [extracted.list]: Object.fromEntries(reports.map((report) => [report.name, report.sanitized])),
  };

  for (const report of reports) {
    errors.push(...report.errors.map((error) => `${report.name}: ${error}`));
    warnings.push(...report.warnings.map((warning) => `${report.name}: ${warning}`));
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    servers: reports.map(({ sanitized: _sanitized, ...report }) => report),
    fixedConfigText: reports.length ? JSON.stringify(sanitizedConfig, null, 2) : "",
    redactedSecretCount,
  };
}
