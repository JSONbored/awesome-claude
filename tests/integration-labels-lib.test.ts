import { describe, expect, it } from "vitest";

import { INTEGRATIONS } from "@/data/integrations";
import {
  integrationDateLabel,
  integrationKindLabel,
  integrationStatusLabel,
} from "@/lib/integration-labels-lib";

describe("integration labels", () => {
  it("names the MCP server kind MCP", () => {
    expect(integrationKindLabel("mcp-server")).toBe("MCP");
  });

  it("has a readable kind and status for every integration", () => {
    for (const integration of INTEGRATIONS) {
      expect(integrationKindLabel(integration.kind)).toMatch(/^[A-Z]/);
      expect(integrationStatusLabel(integration.status)).toMatch(/^[A-Z]/);
    }
  });

  it("formats a registry date and leaves other text alone", () => {
    expect(integrationDateLabel("2026-12-19")).toBe("Dec 19, 2026");
    expect(integrationDateLabel("2026-13-45")).toBe("2026-13-45");
    expect(integrationDateLabel("yesterday")).toBe("yesterday");
  });

  it("uses the HeyClaude icon for the site and its MCP server", () => {
    const marks = Object.fromEntries(INTEGRATIONS.map((i) => [i.slug, i.mark]));
    expect(marks.web).toBe("heyclaude");
    expect(marks["mcp-server"]).toBe("heyclaude");
  });
});
