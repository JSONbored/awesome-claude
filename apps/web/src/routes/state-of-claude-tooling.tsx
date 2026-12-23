import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-claude-tooling");

export const Route = createFileRoute("/state-of-claude-tooling")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).claudeToolingReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfClaudeToolingPage"),
});
