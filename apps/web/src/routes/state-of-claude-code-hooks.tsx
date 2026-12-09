import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const loadReport = () => import("@/components/registry-report-pages/state-of-claude-code-hooks");

export const Route = createFileRoute("/state-of-claude-code-hooks")({
  codeSplitGroupings: [],
  head: async () => (await loadReport()).reportHead(),
  component: lazyRouteComponent(loadReport, "StateOfClaudeCodeHooksPage"),
});
