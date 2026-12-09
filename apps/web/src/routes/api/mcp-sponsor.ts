import { createApiFileRoute } from "@/lib/api/file-route";
import { apiJson, createApiHandler } from "@/lib/api/router";
import { logApiWarn } from "@/lib/api-logs";
import { getSiteDb } from "@/lib/db";
import { MCP_SPONSOR_QUERY, selectMcpSponsor, type McpSponsorRow } from "@/lib/mcp-sponsor-lib";

export const GET = createApiHandler("mcpSponsor.get", async ({ request }) => {
  const db = getSiteDb();
  let rows: McpSponsorRow[] = [];
  if (db) {
    try {
      const result = await db
        .prepare(MCP_SPONSOR_QUERY)
        .bind(new Date().toISOString())
        .all<McpSponsorRow>();
      rows = result.results;
    } catch {
      logApiWarn(request, "mcp_sponsor.lookup_failed");
    }
  }

  const serverTime = Date.now();
  return apiJson(
    { serverTime, sponsor: selectMcpSponsor(rows, serverTime) },
    { headers: { "cache-control": "no-store" } },
  );
});

export const Route = createApiFileRoute("/api/mcp-sponsor")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
