import { createApiFileRoute } from "@/lib/api/file-route";
import { apiJson, createApiHandler } from "@/lib/api/router";
import { logApiWarn } from "@/lib/api-logs";
import { getSiteDb } from "@/lib/db";
import { loadSponsors, type ActiveSponsor } from "@/lib/sponsor-lib";

export const GET = createApiHandler("mcpSponsor.get", async ({ request }) => {
  const db = getSiteDb();
  let sponsors: ActiveSponsor[] = [];
  if (db) {
    try {
      sponsors = await loadSponsors(db, new Date());
    } catch {
      logApiWarn(request, "sponsors.lookup_failed");
    }
  }

  return apiJson(
    { serverTime: Date.now(), sponsors },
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
