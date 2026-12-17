import { createFileRoute } from "@tanstack/react-router";
import { buildLlmsIndexTxt, originOf, respondText } from "@/lib/llms";

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: async ({ request }) => respondText(request, buildLlmsIndexTxt(originOf(request))),
    },
  },
});
