import { createApiFileRoute } from "@/lib/api/file-route";
import { apiJson, createApiHandler } from "@/lib/api/router";
import { logApiWarn } from "@/lib/api-logs";
import { getSiteDb } from "@/lib/db";
import { loadMcpSponsor, type McpSponsor } from "@/lib/mcp-sponsor-lib";

export const GET = createApiHandler("mcpSponsor.get", async ({ request }) => {
  const db = getSiteDb();
  let sponsor: McpSponsor | null = null;
  if (db) {
    try {
      sponsor = await loadMcpSponsor(db, new Date());
    } catch {
      logApiWarn(request, "mcp_sponsor.lookup_failed");
    }
  }

  return apiJson({ serverTime: Date.now(), sponsor }, { headers: { "cache-control": "no-store" } });
});

export const Route = createApiFileRoute("/api/mcp-sponsor")({
  server: {
    handlers: {
      GET: async ({ request, params }) => GET(request, { params }),
    },
  },
});
