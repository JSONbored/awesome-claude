import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-mcp-servers");

export const Route = createFileRoute("/state-of-mcp-servers")({
  codeSplitGroupings: [],
  head: async () => (await loadReport()).reportHead(),
  component: lazyRouteComponent(loadReport, "StateOfMcpServersPage"),
});
