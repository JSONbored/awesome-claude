import { isRecord, sanitizeConfigValue } from "./mcp-config-validator-lib";

export function getServerSanitization(raw: Record<string, unknown>) {
  const sanitized = sanitizeConfigValue("", raw);
  return {
    sanitizedRawValue: isRecord(sanitized.value) ? sanitized.value : {},
    redactedSecretCount: sanitized.redactedCount,
  };
}
