import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-mcp-servers");

export const Route = createFileRoute("/state-of-mcp-servers")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).mcpServersReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfMcpServersPage"),
});
