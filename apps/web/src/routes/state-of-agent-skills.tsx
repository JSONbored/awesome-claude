import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/state-of-agent-skills");

const loadAgentSkillsReport = createServerFn({ method: "GET" }).handler(async () => {
  const { agentSkillsReport } = await import("@/data/report-pages");
  return agentSkillsReport();
});

export const Route = createFileRoute("/state-of-agent-skills")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadAgentSkillsReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfAgentSkillsPage"),
});
