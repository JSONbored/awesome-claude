import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/mcp-security-report");

export const Route = createFileRoute("/mcp-security-report")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).mcpSecurityReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "McpSecurityReportPage"),
});
