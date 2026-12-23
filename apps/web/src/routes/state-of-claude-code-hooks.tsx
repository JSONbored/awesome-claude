import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const loadReport = () => import("@/components/registry-report-pages/state-of-claude-code-hooks");

const loadClaudeCodeHooksReport = createServerFn({ method: "GET" }).handler(async () => {
  const { claudeCodeHooksReport } = await import("@/data/report-pages");
  return claudeCodeHooksReport();
});

export const Route = createFileRoute("/state-of-claude-code-hooks")({
  codeSplitGroupings: [],
  // The report does not change until the next build, so Back shows it at once.
  staleTime: Infinity,
  gcTime: Infinity,
  loader: () => loadClaudeCodeHooksReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfClaudeCodeHooksPage"),
});
