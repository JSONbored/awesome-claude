import { createApiFileRoute } from "@/lib/api/file-route";
import { isCategoryHub } from "@/lib/category-hub-paths";

export const Route = createApiFileRoute("/data/category-hubs/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!params.slug.endsWith(".json")) return new Response(null, { status: 404 });
        const category = params.slug.slice(0, -5);
        if (!isCategoryHub(category)) return new Response(null, { status: 404 });
        const { buildCategoryHubData } = await import("@/lib/category-hub-data.server");
        return Response.json(await buildCategoryHubData(category));
      },
    },
  },
});
