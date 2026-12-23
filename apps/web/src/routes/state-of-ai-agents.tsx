import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/state-of-ai-agents");

const loadAiAgentsReport = createServerFn({ method: "GET" }).handler(async () => {
  const { aiAgentsReport } = await import("@/data/report-pages");
  return aiAgentsReport();
});

export const Route = createFileRoute("/state-of-ai-agents")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadAiAgentsReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfAiAgentsPage"),
});
