import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-ai-agents");

export const Route = createFileRoute("/state-of-ai-agents")({
  codeSplitGroupings: [],
  head: async () => (await loadReport()).reportHead(),
  component: lazyRouteComponent(loadReport, "StateOfAiAgentsPage"),
});
