import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-ai-agents");

export const Route = createFileRoute("/state-of-ai-agents")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).aiAgentsReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfAiAgentsPage"),
});
