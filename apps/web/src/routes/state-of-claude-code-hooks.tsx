import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-claude-code-hooks");

export const Route = createFileRoute("/state-of-claude-code-hooks")({
  codeSplitGroupings: [],
  loader: async () => (await import("@/data/report-pages")).claudeCodeHooksReport(),
  head: async ({ loaderData }) => (loaderData ? (await loadReport()).reportHead(loaderData) : {}),
  component: lazyRouteComponent(loadReport, "StateOfClaudeCodeHooksPage"),
});
