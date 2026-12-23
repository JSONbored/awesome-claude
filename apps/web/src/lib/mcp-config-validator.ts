import {
  buildReportText,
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

function finish(result: Omit<McpConfigValidation, "ok" | "reportText">): McpConfigValidation {
  const checked = { ok: result.errors.length === 0, ...result };
  return { ...checked, reportText: buildReportText(checked) };
}

const unread = (error: string) =>
  finish({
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

  if (!normalizedInput) return unread("Paste a JSON MCP configuration.");
  if (normalizedInput.length > 100_000)
    return unread("Config is too large for browser-side validation.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(normalizedInput);
  } catch (error) {
    parsed = parseWithComments(normalizedInput);
    if (parsed === undefined)
      return unread(error instanceof Error ? `Invalid JSON: ${error.message}` : "Invalid JSON.");
    warnings.push(
      "The file has comments or a comma too many. VS Code and Zed read it anyway, Claude Code and the Claude app do not.",
    );
  }

  const extracted = extractServers(parsed);
  if (extracted.rootError) errors.push(extracted.rootError);
  if (extracted.wrapped) {
    warnings.push("Input looked like a bare servers object; output wraps it in mcpServers.");
  }

  const reports = Object.entries(extracted.servers).map(([name, value]) =>
    validateServer(name, value),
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

  return finish({
    errors,
    warnings,
    servers: reports.map(({ sanitized: _sanitized, ...report }) => report),
    fixedConfigText: reports.length ? JSON.stringify(sanitizedConfig, null, 2) : "",
    redactedSecretCount,
  });
}
