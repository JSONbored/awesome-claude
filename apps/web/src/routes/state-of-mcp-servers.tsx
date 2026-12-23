import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/state-of-mcp-servers");

const loadMcpServersReport = createServerFn({ method: "GET" }).handler(async () => {
  const { mcpServersReport } = await import("@/data/report-pages");
  return mcpServersReport();
});

export const Route = createFileRoute("/state-of-mcp-servers")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadMcpServersReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfMcpServersPage"),
});
