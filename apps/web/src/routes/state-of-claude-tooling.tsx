import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/state-of-claude-tooling");

const loadClaudeToolingReport = createServerFn({ method: "GET" }).handler(async () => {
  const { claudeToolingReport } = await import("@/data/report-pages");
  return claudeToolingReport();
});

export const Route = createFileRoute("/state-of-claude-tooling")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadClaudeToolingReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfClaudeToolingPage"),
});
