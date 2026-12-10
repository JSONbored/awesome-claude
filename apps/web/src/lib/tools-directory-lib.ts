/**
 * Pure helpers for the /tools finder: functional families read from each tool's
 * free-form category and tags, text search and the pricing filter. No React,
 * no network, so the grouping the page shows is unit-tested.
 */

import type { CommercialTool } from "@/types/registry";

export type ToolFamily = { id: string; label: string; pattern: RegExp };

/** A tool can sit in several families (an agent framework with built-in evals is both). */
export const TOOL_FAMILIES: ToolFamily[] = [
  {
    id: "coding",
    label: "Coding agents & editors",
    pattern:
      /\b(ai-coding|coding-agent|terminal-agent|claude-code|code-editor|vs-code|code-review|code-search|cli|skills-cli)\b/,
  },
  {
    id: "agents",
    label: "Agent frameworks",
    pattern:
      /\b(agents?|agent-framework|ai-agent|ai-sdk|orchestration|tool-calling|multi-agent|voice-agents)\b/,
  },
  {
    id: "mcp",
    label: "MCP & integrations",
    pattern: /\b(mcp|mcp-use|tool-integrations|openapi|api-generation|google-workspace)\b/,
  },
  {
    id: "evals",
    label: "Observability & evals",
    pattern:
      /\b(observability|tracing|evaluation|evals?|prompt-testing|prompt-management|guardrails|usage-analytics|llmops)\b/,
  },
  {
    id: "browser",
    label: "Browser & web",
    pattern:
      /\b(browser-automation|browser-harness|web-automation|web-crawling|data-extraction|cua)\b/,
  },
  {
    id: "workflow",
    label: "Workflow automation",
    pattern:
      /\b(workflow-automation|workflow-orchestration|workflow-engine|workflows|data-orchestration|scheduling)\b/,
  },
  {
    id: "data",
    label: "RAG, memory & data",
    pattern:
      /\b(rag|retrieval|memory|vector-database|embeddings|search|documents|datasets|data-quality|dataframe|analytics-database|analytics-engineering)\b/,
  },
  {
    id: "models",
    label: "Models & inference",
    pattern:
      /\b(model-serving|inference|local-inference|local-models|local-llm|fine-tuning|distributed-training|mlops|ai-gateway|llm-caching|diffusion|structured-output|constrained-generation)\b/,
  },
  {
    id: "apps",
    label: "Apps & UI builders",
    pattern:
      /\b(app-builder|ui-generation|web-framework|data-apps|ml-apps|chat-ui|conversational-ai|notebooks|prototyping)\b/,
  },
  {
    id: "security",
    label: "Security & sandboxes",
    pattern: /\b(security|sandbox|opensandbox|credentials|ai-red-teaming|agent-auth|snyk)\b/,
  },
];

function toolText(tool: Pick<CommercialTool, "category" | "tags">): string {
  return [tool.category, ...(tool.tags ?? [])].join(" ").toLowerCase();
}

export function toolFamilies(tool: Pick<CommercialTool, "category" | "tags">): string[] {
  const text = toolText(tool);
  return TOOL_FAMILIES.filter((family) => family.pattern.test(text)).map((family) => family.id);
}

export function toolFamilyCounts(tools: Pick<CommercialTool, "category" | "tags">[]) {
  return TOOL_FAMILIES.map((family) => ({
    id: family.id,
    label: family.label,
    count: tools.filter((tool) => family.pattern.test(toolText(tool))).length,
  })).filter((family) => family.count > 0);
}

/** `pricing` is a PricingModel or "" for any. */
export type ToolFilters = { q?: string; family?: string; pricing?: string };

export const PRICING_LABELS: Record<string, string> = {
  "open-source": "Open source",
  free: "Free",
  freemium: "Freemium",
  paid: "Paid",
  subscription: "Subscription",
  "usage-based": "Usage-based",
  "contact-sales": "Contact sales",
};

export function toolPricingCounts(tools: Pick<CommercialTool, "pricingModel">[]) {
  const counts = new Map<string, number>();
  for (const tool of tools) counts.set(tool.pricingModel, (counts.get(tool.pricingModel) ?? 0) + 1);
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([id, count]) => ({ id, label: PRICING_LABELS[id] ?? id, count }));
}

export function matchesToolQuery(
  tool: Pick<CommercialTool, "name" | "tagline" | "category" | "tags">,
  query: string,
): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [tool.name, tool.tagline, tool.category, ...(tool.tags ?? [])]
    .join(" ")
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/** Featured tools first, then by name; filters applied in one pass. */
export function filterTools<T extends CommercialTool>(
  tools: readonly T[],
  filters: ToolFilters,
): T[] {
  const family = TOOL_FAMILIES.find((item) => item.id === filters.family);
  const pricing = filters.pricing ?? "";
  return tools
    .filter(
      (tool) =>
        (!family || family.pattern.test(toolText(tool))) &&
        (!pricing || tool.pricingModel === pricing) &&
        matchesToolQuery(tool, filters.q ?? ""),
    )
    .sort(
      (left, right) =>
        Number(Boolean(right.featured)) - Number(Boolean(left.featured)) ||
        left.name.localeCompare(right.name),
    );
}

/** Editorial listings need no badge; anything a vendor paid for or links through does. */
export function needsDisclosureBadge(disclosure: string): boolean {
  return disclosure !== "editorial";
}
