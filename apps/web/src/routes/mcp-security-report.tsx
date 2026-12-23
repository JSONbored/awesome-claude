import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/mcp-security-report");

const loadMcpSecurityReport = createServerFn({ method: "GET" }).handler(async () => {
  const { mcpSecurityReport } = await import("@/data/report-pages");
  return mcpSecurityReport();
});

export const Route = createFileRoute("/mcp-security-report")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadMcpSecurityReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "McpSecurityReportPage"),
});
