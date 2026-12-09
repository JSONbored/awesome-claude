import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-agent-skills");

export const Route = createFileRoute("/state-of-agent-skills")({
  codeSplitGroupings: [],
  head: async () => (await loadReport()).reportHead(),
  component: lazyRouteComponent(loadReport, "StateOfAgentSkillsPage"),
});
