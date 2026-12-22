import type { IntegrationKind, IntegrationStatus } from "@/types/registry";

const KIND_LABELS: Record<IntegrationKind, string> = {
  web: "Web",
  extension: "Extension",
  plugin: "Plugin",
  "mcp-server": "MCP",
  feed: "Feed",
  adapter: "Adapter",
  api: "API",
  automation: "Automation",
  package: "Package",
};

const STATUS_LABELS: Record<IntegrationStatus, string> = {
  live: "Live",
  beta: "Beta",
  "read-only": "Read-only",
};

/** The short name a reader sees for an integration kind, e.g. "MCP" for "mcp-server". */
export function integrationKindLabel(kind: IntegrationKind): string {
  return KIND_LABELS[kind];
}

export function integrationStatusLabel(status: IntegrationStatus): string {
  return STATUS_LABELS[status];
}

/** "2026-12-19" as "Dec 19, 2026"; anything that is not such a date is returned unchanged. */
export function integrationDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
