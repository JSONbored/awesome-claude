import { createFileRoute } from "@tanstack/react-router";
import { buildLlmsCategoryTxt, originOf, respondText } from "@/lib/llms";

// /llms/<category>.txt: the link list of one category, linked from /llms.txt.
export const Route = createFileRoute("/llms/$file")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const match = /^([a-z][a-z0-9-]*)\.txt$/.exec(params.file);
        const body = match ? buildLlmsCategoryTxt(originOf(request), match[1]) : null;
        if (!body) return new Response("Not found\n", { status: 404 });
        return respondText(request, body);
      },
    },
  },
});
