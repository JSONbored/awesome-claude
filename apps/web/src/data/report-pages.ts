import { ENTRIES, QUALITY_STATS, REGISTRY_GENERATED_AT } from "@/data/entries";
import { buildAgentsReport } from "@/lib/agents-stats";
import {
  withCategoryBrowseDrilldown,
  withCategoryHubDrilldown,
  withDocsCoverageDrilldown,
  withHostingDrilldown,
  withInstallMethodDrilldown,
  withNotesSignalDrilldown,
  withPlatformDrilldown,
  withSourceDrilldown,
  withSupplyChainSignalDrilldown,
  withTagDrilldown,
  withTransportDrilldown,
  withTrustDrilldown,
} from "@/lib/data-report-drilldown-lib";
import { installMethodDistribution, notesCoverage } from "@/lib/ecosystem-stats";
import { buildHooksReport } from "@/lib/hooks-stats";
import { buildMcpSecurityReport } from "@/lib/mcp-security-stats";
import {
  authDistribution,
  classifyTransport,
  hostingDistribution,
  hostingOf,
  supplyChainCoverage,
  transportDistribution,
} from "@/lib/mcp-stats";
import { pctOf } from "@/lib/pct-of-lib";
import { buildSkillsReport } from "@/lib/skills-stats";
import {
  CATEGORIES,
  HARNESSES,
  PLATFORM_LABEL,
  SOURCE_LABEL,
  TRUST_LABEL,
  type Category,
  type Entry,
  type Platform,
  type SourceStatus,
  type TrustLevel,
} from "@/types/registry";

/** The day of the registry's snapshot, which each report gives as its date. */
const asOf = () => String(REGISTRY_GENERATED_AT).slice(0, 10);

export const agentSkillsReport = () => buildSkillsReport(ENTRIES, asOf());
export const aiAgentsReport = () => buildAgentsReport(ENTRIES, asOf());
export const claudeCodeHooksReport = () => buildHooksReport(ENTRIES, asOf());

type Count = { label: string; count: number };

/** Each count with its share of the total. */
const shares = <T extends Count>(rows: T[], total: number) =>
  rows.map((row) => ({ ...row, pct: pctOf(row.count, total) }));

const present = <T extends Count>(rows: T[]) => rows.filter((row) => row.count > 0);

const TRUST_ORDER: TrustLevel[] = ["trusted", "review", "limited", "blocked"];
const SOURCE_ORDER: SourceStatus[] = ["first-party", "source-backed", "external", "unverified"];

/** What the reports on all entries and on the MCP servers have in common. */
function commonRows(entries: Entry[], category?: Category) {
  const total = entries.length;
  const install = installMethodDistribution(entries);
  const trust = TRUST_ORDER.map((level) => ({
    label: TRUST_LABEL[level],
    count: entries.filter((entry) => entry.trust === level).length,
  }));
  const source = SOURCE_ORDER.map((status) => ({
    label: SOURCE_LABEL[status],
    count: entries.filter((entry) => entry.source === status).length,
  }));
  return {
    asOf: asOf(),
    total,
    trust: withTrustDrilldown(shares(present(trust), total), category),
    source: withSourceDrilldown(shares(present(source), total), category),
    installTotal: install.total,
    install: withInstallMethodDrilldown(shares(install.rows, install.total), category),
    recent: [...entries]
      .sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded)))
      .slice(0, 10)
      .map(({ category, slug, title, dateAdded }) => ({ category, slug, title, dateAdded })),
  };
}

export function claudeToolingReport() {
  const total = ENTRIES.length;
  const notes = notesCoverage(ENTRIES);
  const categories = CATEGORIES.map(({ id, label }) => ({
    label,
    count: ENTRIES.filter((entry) => entry.category === id).length,
  })).sort((a, b) => b.count - a.count);
  const platforms = HARNESSES.map(({ id }) => ({
    label: PLATFORM_LABEL[id],
    count: ENTRIES.filter((entry) => entry.platforms.includes(id as Platform)).length,
  })).sort((a, b) => b.count - a.count);
  return {
    ...commonRows(ENTRIES),
    sourceBacked: QUALITY_STATS.sourceBacked,
    withPrivacyNotes: QUALITY_STATS.withPrivacyNotes,
    categories: withCategoryHubDrilldown(
      shares(categories, total),
      new Map(CATEGORIES.map(({ id, label }) => [label, id])),
    ),
    platforms: withPlatformDrilldown(shares(present(platforms), total)),
    notes: withNotesSignalDrilldown(
      shares(
        [
          { label: "Safety notes", count: notes.safety },
          { label: "Privacy notes", count: notes.privacy },
          { label: "Both", count: notes.both },
        ],
        total,
      ),
    ),
  };
}

export type ClaudeToolingReport = ReturnType<typeof claudeToolingReport>;

// Tags that nearly every server has say nothing about what it connects Claude to.
const GENERIC_TAGS = new Set(["mcp", "mcp-server", "mcp-servers", "claude", "ai", "integration"]);

export function mcpServersReport() {
  const servers = ENTRIES.filter((entry) => entry.category === "mcp");
  const total = servers.length;
  const transport = transportDistribution(servers);
  const hosting = hostingDistribution(servers);
  const hostedAs = (host: ReturnType<typeof hostingOf>) =>
    servers.filter((entry) => hostingOf(classifyTransport(entry)) === host).length;
  const tags = new Map<string, number>();
  for (const { tags: own } of servers) {
    for (const raw of own ?? []) {
      const tag = raw.toLowerCase().trim();
      if (tag && !GENERIC_TAGS.has(tag)) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
  }
  return {
    ...commonRows(servers, "mcp"),
    // Anything that is not unverified, as in QUALITY_STATS (#5579).
    sourceBacked: servers.filter((entry) => entry.source !== "unverified").length,
    remote: hostedAs("Remote (hosted)"),
    local: hostedAs("Local (stdio)"),
    transport: withTransportDrilldown(shares(transport.rows, transport.total), "mcp"),
    hosting: withHostingDrilldown(shares(hosting.rows, hosting.total), "mcp"),
    tags: withTagDrilldown(
      shares(
        [...tags]
          .map(([label, count]) => ({ label, count }))
          .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
          .slice(0, 12),
        total,
      ),
    ),
  };
}

export type McpServersReport = ReturnType<typeof mcpServersReport>;

export function mcpSecurityReport() {
  const servers = ENTRIES.filter((entry) => entry.category === "mcp");
  const total = servers.length;
  const notes = notesCoverage(servers);
  const auth = authDistribution(servers);
  const hosting = hostingDistribution(servers);
  const supply = supplyChainCoverage(servers);
  const safety = { label: "Safety notes", count: notes.safety };
  const privacy = { label: "Privacy notes", count: notes.privacy };
  return {
    model: buildMcpSecurityReport(ENTRIES, asOf()),
    total,
    safetyNotes: notes.safety,
    privacyNotes: notes.privacy,
    packageVerified: supply.packageVerified,
    notes: withNotesSignalDrilldown(
      shares([safety, privacy, { label: "Both", count: notes.both, rowKey: "both" }], total),
      "mcp",
    ),
    auth: withCategoryBrowseDrilldown(
      shares(
        auth.rows.map(({ label, count }) => ({
          label,
          count,
          rowKey: label.toLowerCase().replace(/\s+/g, "-"),
        })),
        auth.total,
      ),
      "mcp",
    ),
    hosting: withHostingDrilldown(shares(hosting.rows, hosting.total), "mcp"),
    supply: withSupplyChainSignalDrilldown(
      shares(
        [
          { label: "Verified package", count: supply.packageVerified },
          { label: "Checksummed download", count: supply.checksummedDownload },
        ],
        total,
      ),
      "mcp",
    ),
    docs: withDocsCoverageDrilldown(
      shares(
        [
          {
            label: "Prerequisites listed",
            count: servers.filter((entry) => (entry.prerequisites?.length ?? 0) > 0).length,
            rowKey: "prerequisites",
          },
          safety,
          privacy,
          {
            label: "Troubleshooting",
            count: servers.filter((entry) => entry.hasTroubleshooting).length,
            rowKey: "troubleshooting",
          },
        ],
        total,
      ),
      "mcp",
    ),
  };
}

export type McpSecurityReport = ReturnType<typeof mcpSecurityReport>;
