import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/mcp-security-report");

export const Route = createFileRoute("/mcp-security-report")({
  codeSplitGroupings: [],
  head: async () => (await loadReport()).reportHead(),
  component: lazyRouteComponent(loadReport, "McpSecurityReportPage"),
});
