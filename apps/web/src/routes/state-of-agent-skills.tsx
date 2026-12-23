import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-agent-skills");

export const Route = createFileRoute("/state-of-agent-skills")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).agentSkillsReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfAgentSkillsPage"),
});
